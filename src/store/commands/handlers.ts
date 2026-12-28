import { tabService } from '../../services/tabService';
import { logger } from '../../utils/logger';
import { parseNumericId } from '../utils';
import { applyVaultDiff } from './vaultDiff';
import {
  CommandContext,
  CommandFingerprint,
  CommandRecord,
  CommandResult,
  GroupDescriptor,
  TabRestoreEntry,
} from './types';

type Direction = 'forward' | 'backward';

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

async function validateTabExists(tabId: number, fingerprint?: CommandFingerprint): Promise<string | null> {
  if (!fingerprint || (!fingerprint.url && !fingerprint.title)) return null;
  try {
    const tab = await tabService.getTab(tabId);
    if (!tab) return `Tab ${tabId} no longer exists.`;
    if (fingerprint.url && typeof tab.url === 'string' && tab.url !== fingerprint.url) {
      return `Tab ${tabId} now points to a different page.`;
    }
    return null;
  } catch {
    return `Tab ${tabId} no longer exists.`;
  }
}

async function closeTabEntries(entries: TabRestoreEntry[]): Promise<{ warnings: string[]; closed: number }> {
  const warnings: string[] = [];
  let closed = 0;
  for (const entry of entries) {
    if (entry.currentTabId === null) continue;
    try {
      await tabService.closeTab(entry.currentTabId);
      entry.currentTabId = null;
      closed += 1;
    } catch (error) {
      warnings.push(`Could not close tab "${entry.snapshot.title || entry.snapshot.url}": ${errorMessage(error)}`);
    }
  }
  return { warnings, closed };
}

async function recreateTabEntries(entries: TabRestoreEntry[]): Promise<{ warnings: string[]; created: number }> {
  const warnings: string[] = [];
  let created = 0;
  const groupBuckets = new Map<string, { group: NonNullable<TabRestoreEntry['snapshot']['group']>; tabIds: number[] }>();

  for (const entry of entries) {
    if (entry.currentTabId !== null) continue;
    const snapshot = entry.snapshot;
    if (!snapshot.url) {
      warnings.push(`Skipped a tab with no URL${snapshot.title ? ` ("${snapshot.title}")` : ''}.`);
      continue;
    }
    try {
      const createdTab = await tabService.createTab({
        url: snapshot.url,
        active: false,
        pinned: snapshot.pinned === true,
      });
      if (typeof createdTab?.id !== 'number') {
        warnings.push(`Could not restore tab "${snapshot.title || snapshot.url}".`);
        continue;
      }
      entry.currentTabId = createdTab.id;
      created += 1;
      if (snapshot.muted) {
        try {
          await tabService.muteTab(createdTab.id);
        } catch (error) {
          warnings.push(`Restored tab "${snapshot.title || snapshot.url}" but could not mute it: ${errorMessage(error)}`);
        }
      }
      if (snapshot.group) {
        const key = snapshot.group.key || `${snapshot.group.title}|${snapshot.group.color}`;
        const bucket = groupBuckets.get(key) ?? { group: snapshot.group, tabIds: [] };
        bucket.tabIds.push(createdTab.id);
        groupBuckets.set(key, bucket);
      }
    } catch (error) {
      warnings.push(`Could not restore tab "${snapshot.title || snapshot.url}": ${errorMessage(error)}`);
    }
  }

  for (const entry of entries) {
    if (entry.currentTabId === null || typeof entry.snapshot.index !== 'number') continue;
    try {
      await tabService.moveTab(entry.currentTabId, entry.snapshot.index, entry.snapshot.windowId);
    } catch {
      // Position is best effort; the tab still exists.
    }
  }

  for (const bucket of groupBuckets.values()) {
    try {
      const groupId = await tabService.createIsland(
        bucket.tabIds,
        bucket.group.title,
        bucket.group.color as chrome.tabGroups.Color
      );
      if (groupId === null) {
        warnings.push(`Could not restore group "${bucket.group.title || 'Untitled Group'}".`);
      } else if (bucket.group.collapsed) {
        await tabService.updateTabGroupCollapse(groupId, true);
      }
    } catch (error) {
      warnings.push(`Could not restore group "${bucket.group.title || 'Untitled Group'}": ${errorMessage(error)}`);
    }
  }

  return { warnings, created };
}

async function handleMoveTab(record: Extract<CommandRecord, { type: 'move-tab' }>, direction: Direction): Promise<CommandResult> {
  const p = record.payload;
  const validation = await validateTabExists(p.tabId, p.fingerprint);
  if (validation) {
    return { ok: true, skipped: true, warnings: [validation] };
  }

  const targetIndex = direction === 'forward' ? p.toIndex : p.fromIndex;
  const targetGroupId = direction === 'forward' ? p.toGroupId : p.fromGroupId;
  const targetWindowId = direction === 'forward' ? p.toWindowId : p.fromWindowId;

  try {
    await tabService.moveTab(p.tabId, targetIndex, targetWindowId);
    if (targetGroupId !== -1) {
      await tabService.groupTab(p.tabId, targetGroupId);
    } else {
      try {
        await tabService.ungroupTab(p.tabId);
      } catch (error) {
        logger.warn('[MoveTabHandler] Failed to ungroup tab:', error);
      }
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

async function handleMoveIsland(record: Extract<CommandRecord, { type: 'move-island' }>, direction: Direction): Promise<CommandResult> {
  const p = record.payload;
  const targetIndex = direction === 'forward' ? p.toIndex : p.fromIndex;
  const targetWindowId = direction === 'forward' ? p.toWindowId : p.fromWindowId;
  try {
    await tabService.moveIsland(p.islandId, targetIndex, targetWindowId);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

async function handleVaultDiff(record: Extract<CommandRecord, { type: 'vault-diff' }>, direction: Direction, ctx: CommandContext): Promise<CommandResult> {
  const current = ctx.get().vault;
  const applied = applyVaultDiff(current, record.payload, direction);
  if (!applied.changed) {
    const warnings = applied.warnings.length > 0
      ? applied.warnings
      : ['The vault already matches this step.'];
    return { ok: true, skipped: applied.warnings.length > 0, warnings };
  }

  ctx.set({ vault: applied.vault });
  try {
    const persist = await ctx.get().persistVault(
      applied.vault,
      ctx.get().appearanceSettings.vaultSyncEnabled,
      current
    );
    if (!persist.success) {
      ctx.set({ vault: current });
      return { ok: false, error: persist.error || 'Failed to save vault', warnings: applied.warnings };
    }
    return { ok: true, warnings: applied.warnings };
  } catch (error) {
    ctx.set({ vault: current });
    return { ok: false, error: errorMessage(error), warnings: applied.warnings };
  }
}

async function handleCloseTabs(record: Extract<CommandRecord, { type: 'close-tabs' }>, direction: Direction): Promise<CommandResult> {
  const entries = record.payload.tabs;
  if (entries.length === 0) return { ok: true, skipped: true, warnings: ['No tabs to close.'] };

  if (direction === 'forward') {
    const { warnings, closed } = await closeTabEntries(entries);
    if (closed === 0) {
      return { ok: true, skipped: true, warnings: warnings.length > 0 ? warnings : ['Tabs are already closed.'] };
    }
    return { ok: true, warnings };
  }

  const alreadyOpen = entries.filter((entry) => entry.currentTabId !== null);
  if (alreadyOpen.length === entries.length) {
    return { ok: true, skipped: true, warnings: ['Tabs are already open.'] };
  }
  const { warnings, created } = await recreateTabEntries(entries);
  if (created === 0) {
    return { ok: true, skipped: true, warnings: warnings.length > 0 ? warnings : ['No tabs could be restored.'] };
  }
  return { ok: true, warnings };
}

async function handleAddTabs(record: Extract<CommandRecord, { type: 'add-tabs' }>, direction: Direction): Promise<CommandResult> {
  const entries = record.payload.tabs;
  if (entries.length === 0) return { ok: true, skipped: true, warnings: ['No tabs to change.'] };

  if (direction === 'backward') {
    const { warnings, closed } = await closeTabEntries(entries);
    if (closed === 0) {
      return { ok: true, skipped: true, warnings: warnings.length > 0 ? warnings : ['Tabs are already closed.'] };
    }
    return { ok: true, warnings };
  }

  const alreadyOpen = entries.filter((entry) => entry.currentTabId !== null);
  if (alreadyOpen.length === entries.length) {
    return { ok: true, skipped: true, warnings: ['Tabs are already open.'] };
  }
  const { warnings, created } = await recreateTabEntries(entries);
  if (created === 0) {
    return { ok: true, skipped: true, warnings: warnings.length > 0 ? warnings : ['No tabs could be restored.'] };
  }
  return { ok: true, warnings };
}

async function handleTabProperty(record: Extract<CommandRecord, { type: 'tab-property' }>, direction: Direction): Promise<CommandResult> {
  const p = record.payload;
  const warning = await validateTabExists(p.tabId, p.fingerprint);
  if (warning) return { ok: true, skipped: true, warnings: [warning] };
  const target = direction === 'forward' ? p.after : p.before;
  try {
    if (p.property === 'pinned') {
      if (target) await tabService.pinTab(p.tabId);
      else await tabService.unpinTab(p.tabId);
    } else if (target) {
      await tabService.muteTab(p.tabId);
    } else {
      await tabService.unmuteTab(p.tabId);
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

async function handleFreezeTabs(record: Extract<CommandRecord, { type: 'freeze-tabs' }>, direction: Direction): Promise<CommandResult> {
  const tabIds = record.payload.tabIds;
  if (tabIds.length === 0) return { ok: true, skipped: true, warnings: ['No tabs to freeze.'] };

  if (direction === 'forward') {
    const warnings: string[] = [];
    let frozen = 0;
    for (const tabId of tabIds) {
      try {
        const result = await tabService.discardTab(tabId);
        if (result) frozen += 1;
        else warnings.push(`Tab ${tabId} could not be frozen.`);
      } catch (error) {
        warnings.push(`Tab ${tabId} could not be frozen: ${errorMessage(error)}`);
      }
    }
    if (frozen === 0) return { ok: true, skipped: true, warnings };
    return { ok: true, warnings };
  }

  const warnings = ['Frozen tabs were reloaded. Page state could not be restored.'];
  let reloaded = 0;
  for (const tabId of tabIds) {
    try {
      await tabService.reloadTab(tabId);
      reloaded += 1;
    } catch (error) {
      warnings.push(`Tab ${tabId} could not be reloaded: ${errorMessage(error)}`);
    }
  }
  if (reloaded === 0) {
    return { ok: true, skipped: true, warnings: ['The frozen tabs no longer exist.', ...warnings] };
  }
  return { ok: true, warnings };
}

async function applyGroupDescriptor(groupId: number, group: GroupDescriptor): Promise<void> {
  await tabService.updateTabGroup(groupId, {
    title: group.title,
    color: group.color as chrome.tabGroups.Color,
  });
  if (typeof group.collapsed === 'boolean') {
    await tabService.updateTabGroupCollapse(groupId, group.collapsed);
  }
}

async function handleGroupTabs(record: Extract<CommandRecord, { type: 'group-tabs' }>, direction: Direction): Promise<CommandResult> {
  const p = record.payload;
  if (direction === 'forward') {
    try {
      const groupId = await tabService.createIsland(
        p.tabIds,
        p.group.title,
        p.group.color as chrome.tabGroups.Color
      );
      if (groupId === null) {
        return { ok: true, skipped: true, warnings: ['None of these tabs are available to group.'] };
      }
      p.groupId = groupId;
      try {
        await applyGroupDescriptor(groupId, p.group);
      } catch (error) {
        return { ok: true, warnings: [`Group created but not fully styled: ${errorMessage(error)}`] };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  }

  const warnings: string[] = [];
  let ungrouped = 0;
  for (const tabId of p.tabIds) {
    try {
      await tabService.ungroupTab(tabId);
      ungrouped += 1;
    } catch (error) {
      warnings.push(`Tab ${tabId} could not be ungrouped: ${errorMessage(error)}`);
    }
  }
  p.groupId = null;
  if (ungrouped === 0) return { ok: true, skipped: true, warnings };
  return { ok: true, warnings };
}

async function handleUngroupTabs(record: Extract<CommandRecord, { type: 'ungroup-tabs' }>, direction: Direction): Promise<CommandResult> {
  const entries = record.payload.tabs;
  if (entries.length === 0) return { ok: true, skipped: true, warnings: ['No tabs to ungroup.'] };

  if (direction === 'forward') {
    const warnings: string[] = [];
    let ungrouped = 0;
    for (const entry of entries) {
      if (!entry.group) continue;
      try {
        await tabService.ungroupTab(entry.tabId);
        ungrouped += 1;
      } catch (error) {
        warnings.push(`Tab ${entry.tabId} could not be ungrouped: ${errorMessage(error)}`);
      }
    }
    if (ungrouped === 0) return { ok: true, skipped: true, warnings: warnings.length > 0 ? warnings : ['Tabs are not grouped.'] };
    return { ok: true, warnings };
  }

  const buckets = new Map<string, { group: GroupDescriptor; tabIds: number[] }>();
  entries.forEach((entry) => {
    if (!entry.group) return;
    const key = entry.groupKey || `${entry.group.title}|${entry.group.color}`;
    const bucket = buckets.get(key) ?? { group: entry.group, tabIds: [] };
    bucket.tabIds.push(entry.tabId);
    buckets.set(key, bucket);
  });

  if (buckets.size === 0) {
    return { ok: true, skipped: true, warnings: ['No saved group information for these tabs.'] };
  }

  const warnings: string[] = [];
  let restored = 0;
  for (const bucket of buckets.values()) {
    try {
      const groupId = await tabService.createIsland(
        bucket.tabIds,
        bucket.group.title,
        bucket.group.color as chrome.tabGroups.Color
      );
      if (groupId === null) {
        warnings.push(`Group "${bucket.group.title || 'Untitled Group'}" could not be restored because its tabs are gone.`);
        continue;
      }
      restored += 1;
      await applyGroupDescriptor(groupId, bucket.group);
    } catch (error) {
      warnings.push(`Group "${bucket.group.title || 'Untitled Group'}" could not be restored: ${errorMessage(error)}`);
    }
  }
  if (restored === 0) return { ok: true, skipped: true, warnings };
  return { ok: true, warnings };
}

async function handleRenameGroup(record: Extract<CommandRecord, { type: 'rename-group' }>, direction: Direction): Promise<CommandResult> {
  const p = record.payload;
  const title = direction === 'forward' ? p.after : p.before;
  try {
    const ok = await tabService.updateTabGroup(p.groupId, { title });
    if (!ok) return { ok: false, error: 'Group is no longer available or cannot be edited.' };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

async function handleCollapseGroup(record: Extract<CommandRecord, { type: 'collapse-group' }>, direction: Direction): Promise<CommandResult> {
  const p = record.payload;
  const collapsed = direction === 'forward' ? p.after : p.before;
  try {
    const ok = await tabService.updateTabGroupCollapse(p.groupId, collapsed);
    if (!ok) return { ok: false, error: 'Group is no longer available or cannot be collapsed on this browser.' };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

async function handleOrderLive(record: Extract<CommandRecord, { type: 'order-live' }>, direction: Direction): Promise<CommandResult> {
  const targetIds = direction === 'forward' ? record.payload.after : record.payload.before;
  if (targetIds.length === 0) return { ok: true, skipped: true, warnings: ['No items to reorder.'] };

  let live;
  try {
    live = await tabService.getLiveTabsAndGroups();
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }

  const byId = new Map<string, typeof live[number]>();
  live.forEach((item) => byId.set(String(item.id), item));

  const warnings: string[] = [];
  let moved = 0;
  let targetIndex = 0;
  for (const id of targetIds) {
    const item = byId.get(String(id));
    if (!item) {
      warnings.push(`Skipped a missing item while restoring tab order.`);
      continue;
    }
    const numericId = parseNumericId(item.id);
    if (numericId === null) continue;
    try {
      if ('tabs' in item) {
        await tabService.moveIsland(numericId, targetIndex);
        targetIndex += item.tabs.length || 0;
      } else {
        await tabService.moveTab(numericId, targetIndex);
        targetIndex += 1;
      }
      moved += 1;
    } catch (error) {
      warnings.push(`Could not reorder item ${id}: ${errorMessage(error)}`);
      targetIndex += 'tabs' in item ? (item.tabs.length || 0) : 1;
    }
  }

  if (moved === 0) {
    return { ok: true, skipped: true, warnings: warnings.length > 0 ? warnings : ['Items are no longer available.'] };
  }
  return { ok: true, warnings };
}

async function handleBatch(record: Extract<CommandRecord, { type: 'batch' }>, direction: Direction, ctx: CommandContext): Promise<CommandResult> {
  const steps = direction === 'forward' ? record.payload.steps : [...record.payload.steps].reverse();
  const warnings: string[] = [];
  const idRemap: Record<string, string> = {};
  let anyChanged = false;

  for (const step of steps) {
    const result = await executeRecord(step, direction, ctx);
    if (result.warnings) warnings.push(...result.warnings);
    if (result.idRemap) Object.assign(idRemap, result.idRemap);
    if (!result.ok) {
      return {
        ok: false,
        error: result.error || 'A step in this action failed.',
        warnings,
        idRemap: Object.keys(idRemap).length > 0 ? idRemap : undefined,
      };
    }
    if (!result.skipped) anyChanged = true;
  }

  return {
    ok: true,
    warnings,
    skipped: !anyChanged,
    idRemap: Object.keys(idRemap).length > 0 ? idRemap : undefined,
  };
}

export async function executeRecord(
  record: CommandRecord,
  direction: Direction,
  ctx: CommandContext
): Promise<CommandResult> {
  try {
    switch (record.type) {
      case 'move-tab':
        return await handleMoveTab(record, direction);
      case 'move-island':
        return await handleMoveIsland(record, direction);
      case 'vault-diff':
        return await handleVaultDiff(record, direction, ctx);
      case 'close-tabs':
        return await handleCloseTabs(record, direction);
      case 'add-tabs':
        return await handleAddTabs(record, direction);
      case 'tab-property':
        return await handleTabProperty(record, direction);
      case 'freeze-tabs':
        return await handleFreezeTabs(record, direction);
      case 'group-tabs':
        return await handleGroupTabs(record, direction);
      case 'ungroup-tabs':
        return await handleUngroupTabs(record, direction);
      case 'rename-group':
        return await handleRenameGroup(record, direction);
      case 'collapse-group':
        return await handleCollapseGroup(record, direction);
      case 'order-live':
        return await handleOrderLive(record, direction);
      case 'batch':
        return await handleBatch(record, direction, ctx);
      case 'legacy':
        return { ok: false, error: 'This action cannot be replayed.' };
      default: {
        const exhaustive: never = record;
        return { ok: false, error: `Unknown command type: ${String(exhaustive)}` };
      }
    }
  } catch (error) {
    logger.error('[Handlers] Command failed:', error);
    return { ok: false, error: errorMessage(error) };
  }
}
