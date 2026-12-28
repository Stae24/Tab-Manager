import { LiveItem, Tab, UniversalId } from '../../types/index';
import { tabService } from '../../services/tabService';
import { logger } from '../../utils/logger';
import { isIsland, parseNumericId } from '../utils';
import type { StoreState } from '../types';
import {
  GroupDescriptor,
  TabRestoreEntry,
  UngroupEntry,
} from './types';
import {
  createTabRestoreEntry,
  groupDescriptorFromIsland,
} from './liveSnapshots';

type GetState = () => StoreState;

interface FoundTab {
  tab: Tab;
  group: GroupDescriptor | null;
}

function findTabInfo(islands: LiveItem[], tabId: number): FoundTab | null {
  for (const item of islands) {
    if (isIsland(item)) {
      const tab = item.tabs.find((t) => parseNumericId(t.id) === tabId);
      if (tab) return { tab, group: groupDescriptorFromIsland(item) };
    } else if (parseNumericId(item.id) === tabId) {
      return { tab: item, group: null };
    }
  }
  return null;
}

async function fetchMissingTab(tabId: number): Promise<TabRestoreEntry | null> {
  if (typeof tabService.getTab !== 'function') return null;
  try {
    const tab = await tabService.getTab(tabId);
    if (!tab) return null;
    let group: TabRestoreEntry['snapshot']['group'] = null;
    if (typeof tab.groupId === 'number' && tab.groupId !== -1 && typeof tabService.getTabGroup === 'function') {
      try {
        const meta = await tabService.getTabGroup(tab.groupId);
        if (meta) {
          group = {
            key: `live-group-${meta.id}`,
            title: meta.title || '',
            color: meta.color || 'grey',
            collapsed: meta.collapsed === true,
          };
        }
      } catch {
        group = null;
      }
    }
    return {
      snapshot: {
        title: tab.title || 'Untitled',
        url: tab.url || '',
        favicon: tab.favIconUrl || '',
        pinned: tab.pinned === true,
        muted: tab.mutedInfo?.muted === true,
        discarded: tab.discarded === true,
        active: false,
        index: typeof tab.index === 'number' ? tab.index : undefined,
        windowId: typeof tab.windowId === 'number' ? tab.windowId : undefined,
        group,
      },
      currentTabId: null,
      historyTabId: tabId,
    };
  } catch {
    return null;
  }
}

export async function buildRestoreEntries(
  islands: LiveItem[],
  tabIds: number[],
  options: { currentTabId: number | null }
): Promise<TabRestoreEntry[]> {
  const entries: TabRestoreEntry[] = [];
  const seen = new Set<number>();

  for (const item of islands) {
    if (isIsland(item)) {
      const group = groupDescriptorFromIsland(item);
      for (const tab of item.tabs) {
        const numericId = parseNumericId(tab.id);
        if (numericId !== null && tabIds.includes(numericId) && !seen.has(numericId)) {
          seen.add(numericId);
          entries.push(createTabRestoreEntry(tab, group, options.currentTabId));
        }
      }
    } else {
      const numericId = parseNumericId(item.id);
      if (numericId !== null && tabIds.includes(numericId) && !seen.has(numericId)) {
        seen.add(numericId);
        entries.push(createTabRestoreEntry(item, null, options.currentTabId));
      }
    }
  }

  for (const tabId of tabIds) {
    if (seen.has(tabId)) continue;
    const entry = await fetchMissingTab(tabId);
    if (entry) {
      entry.currentTabId = options.currentTabId;
      entries.push(entry);
    }
  }

  return entries;
}

function uniqueIds(tabIds: number[]): number[] {
  return Array.from(new Set(tabIds.filter((id) => Number.isFinite(id) && id > 0)));
}

function groupIdFromKey(key: string | undefined): number | null {
  if (!key) return null;
  const match = /^live-group-(\d+)$/.exec(key);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function buildUngroupEntries(
  islands: LiveItem[],
  tabIds: number[]
): Promise<UngroupEntry[]> {
  const ids = uniqueIds(tabIds);
  const entries: UngroupEntry[] = [];
  const seen = new Set<number>();

  for (const item of islands) {
    if (!isIsland(item)) continue;
    const numericGroupId = parseNumericId(item.id);
    const groupKey = String(item.id);
    const group = groupDescriptorFromIsland(item);
    for (const tab of item.tabs) {
      const numericId = parseNumericId(tab.id);
      if (numericId !== null && ids.includes(numericId) && !seen.has(numericId)) {
        seen.add(numericId);
        entries.push({ tabId: numericId, groupKey, group, groupId: numericGroupId });
      }
    }
  }

  for (const tabId of ids) {
    if (seen.has(tabId)) continue;
    const entry = await fetchMissingTab(tabId);
    const snapshotGroup = entry?.snapshot.group;
    if (!snapshotGroup) continue;
    seen.add(tabId);
    entries.push({
      tabId,
      groupKey: snapshotGroup.key,
      group: {
        title: snapshotGroup.title,
        color: snapshotGroup.color,
        collapsed: snapshotGroup.collapsed === true,
      },
      groupId: groupIdFromKey(snapshotGroup.key),
    });
  }

  return entries;
}

async function resolveGroupDescriptor(groupId: number | undefined): Promise<GroupDescriptor> {
  if (typeof groupId === 'number' && typeof tabService.getTabGroup === 'function') {
    try {
      const meta = await tabService.getTabGroup(groupId);
      if (meta) {
        return {
          title: meta.title || '',
          color: meta.color || 'grey',
          collapsed: meta.collapsed === true,
        };
      }
    } catch {
      // Fall back to a neutral descriptor.
    }
  }
  return { title: '', color: 'grey', collapsed: false };
}

export async function closeLiveTabIds(
  tabIds: number[],
  label: string | undefined,
  get: GetState
): Promise<void> {
  const ids = uniqueIds(tabIds);
  if (ids.length === 0) return;
  const state = get();
  const entries = await buildRestoreEntries(state.islands, ids, { currentTabId: null });
  try {
    await tabService.closeTabs(ids);
  } catch (error) {
    logger.error('[TabActions] Failed to close tabs:', error);
    return;
  }
  if (entries.length > 0) {
    get().recordHistory(
      { type: 'close-tabs', payload: { tabs: entries } },
      label ?? (entries.length === 1 ? 'Close tab' : `Close ${entries.length} tabs`),
      { notable: true }
    );
  }
  await state.syncLiveTabs();
}

export async function closeLiveIsland(
  islandId: UniversalId,
  get: GetState
): Promise<void> {
  const state = get();
  const island = state.islands.find((item) => String(item.id) === String(islandId) && isIsland(item));
  if (!island || !isIsland(island)) return;
  const tabIds = island.tabs
    .map((tab) => parseNumericId(tab.id))
    .filter((id): id is number => id !== null);
  if (tabIds.length === 0) return;

  const group = groupDescriptorFromIsland(island);
  const entries = island.tabs.map((tab) => createTabRestoreEntry(tab, group, null));

  try {
    await tabService.closeTabs(tabIds);
  } catch (error) {
    logger.error('[TabActions] Failed to close island tabs:', error);
    return;
  }
  get().recordHistory(
    { type: 'close-tabs', payload: { tabs: entries } },
    island.title ? `Close group "${island.title}"` : 'Close group',
    { notable: true }
  );
  await state.syncLiveTabs();
}

export async function freezeLiveTabs(
  tabIds: number[],
  label: string | undefined,
  get: GetState
): Promise<void> {
  const ids = uniqueIds(tabIds);
  if (ids.length === 0) return;
  const results = await tabService.discardTabs(ids);
  const frozenIds: number[] = [];
  results.forEach((result, index) => {
    if (result) frozenIds.push(ids[index]);
  });
  if (frozenIds.length > 0) {
    get().recordHistory(
      { type: 'freeze-tabs', payload: { tabIds: frozenIds } },
      label ?? (frozenIds.length === 1 ? 'Freeze tab' : `Freeze ${frozenIds.length} tabs`),
      { notable: false }
    );
  }
  await get().syncLiveTabs();
}

export async function setTabProperty(
  tabId: number,
  property: 'pinned' | 'muted',
  nextValue: boolean,
  get: GetState
): Promise<void> {
  const state = get();
  const found = findTabInfo(state.islands, tabId);
  const before = property === 'pinned' ? found?.tab.pinned === true : found?.tab.muted === true;
  try {
    if (property === 'pinned') {
      if (nextValue) await tabService.pinTab(tabId);
      else await tabService.unpinTab(tabId);
    } else if (nextValue) {
      await tabService.muteTab(tabId);
    } else {
      await tabService.unmuteTab(tabId);
    }
  } catch (error) {
    logger.error('[TabActions] Failed to update tab property:', error);
    return;
  }
  get().recordHistory(
    {
      type: 'tab-property',
      payload: {
        tabId,
        property,
        before: typeof before === 'boolean' ? before : !nextValue,
        after: nextValue,
        fingerprint: found?.tab.url ? { url: found.tab.url, title: found.tab.title } : undefined,
      },
    },
    property === 'pinned' ? (nextValue ? 'Pin tab' : 'Unpin tab') : (nextValue ? 'Mute tab' : 'Unmute tab'),
    { notable: false }
  );
  await state.syncLiveTabs();
}

export async function ungroupLiveTabs(
  tabIds: number[],
  get: GetState
): Promise<void> {
  const ids = uniqueIds(tabIds);
  if (ids.length === 0) return;
  const state = get();
  const entries = await buildUngroupEntries(state.islands, ids);

  if (entries.length === 0) return;

  try {
    await tabService.ungroupTab(ids);
  } catch (error) {
    logger.error('[TabActions] Failed to ungroup tabs:', error);
    return;
  }

  get().recordHistory(
    { type: 'ungroup-tabs', payload: { tabs: entries } },
    entries.length === 1 ? 'Ungroup tab' : `Ungroup ${entries.length} tabs`,
    { notable: false }
  );
  await state.syncLiveTabs();
}

export async function groupLiveTabs(
  tabIds: number[],
  label: string,
  get: GetState
): Promise<{ groupedCount: number; groupId?: number } | undefined> {
  const ids = uniqueIds(tabIds);
  let outcome: { groupedCount: number; groupId?: number } | undefined;
  try {
    const result = await tabService.consolidateAndGroupTabs(ids, { color: 'random' });
    if (!result || !result.groupId || ids.length === 0) {
      outcome = result;
    } else {
      const group = await resolveGroupDescriptor(result.groupId);
      get().recordHistory(
        {
          type: 'group-tabs',
          payload: { tabIds: ids, group, groupId: result.groupId },
        },
        label,
        { notable: true }
      );
      outcome = result;
    }
  } catch (error) {
    logger.error('[TabActions] Failed to group tabs:', error);
  }
  await get().syncLiveTabs();
  return outcome;
}

export async function duplicateLiveTab(
  tabId: number,
  get: GetState
): Promise<void> {
  const state = get();
  const found = findTabInfo(state.islands, tabId);
  try {
    const duplicated = await tabService.duplicateTab(tabId);
    const newId = typeof duplicated?.id === 'number' ? duplicated.id : null;
    if (newId !== null && found) {
      const snapshot = createTabRestoreEntry(found.tab, null, newId).snapshot;
      get().recordHistory(
        { type: 'add-tabs', payload: { tabs: [{ snapshot, currentTabId: newId }] } },
        'Duplicate tab',
        { notable: true }
      );
    }
  } catch (error) {
    logger.error('[TabActions] Failed to duplicate tab:', error);
  }
  await state.syncLiveTabs();
}

export async function duplicateLiveIsland(
  islandId: UniversalId,
  get: GetState
): Promise<void> {
  const state = get();
  const island = state.islands.find((item) => String(item.id) === String(islandId) && isIsland(item));
  if (!island || !isIsland(island)) return;
  const originalIds = island.tabs
    .map((tab) => parseNumericId(tab.id))
    .filter((id): id is number => id !== null);
  if (originalIds.length === 0) return;

  try {
    const newIds = await tabService.duplicateIsland(originalIds);
    const group = {
      key: `duplicate-${String(island.id)}-${Date.now()}`,
      title: 'Copy',
      color: island.color || 'grey',
      collapsed: false,
    };
    const entries: TabRestoreEntry[] = [];
    island.tabs.forEach((tab, index) => {
      const newId = newIds[index];
      if (typeof newId === 'number') {
        entries.push(createTabRestoreEntry(tab, group, newId));
      }
    });
    if (entries.length > 0) {
      get().recordHistory(
        { type: 'add-tabs', payload: { tabs: entries } },
        'Duplicate group',
        { notable: true }
      );
    }
  } catch (error) {
    logger.error('[TabActions] Failed to duplicate group:', error);
  }
  await state.syncLiveTabs();
}

export function getLiveOrderIds(islands: LiveItem[]): string[] {
  return islands.map((item) => String(item.id));
}
