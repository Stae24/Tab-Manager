import { Tab } from '../../types/index';
import { CommandType, CommandFunction, CommandResult, SearchContext } from '../types';
import { parseNumericId } from '../../store/utils';
import { useStore } from '../../store/useStore';
import { findItemInList } from '../../store/utils';
import { tabService } from '../../services/tabService';
import { logger } from '../../utils/logger';
import { isIsland } from '../../store/utils';
import { groupDescriptorFromIsland } from '../../store/commands/liveSnapshots';
import type { CommandRecord, GroupDescriptor, UngroupEntry } from '../../store/commands/types';
import { buildRestoreEntries } from '../../store/commands/liveActions';

function recordHistorySafe(record: CommandRecord, label: string, notable: boolean): void {
  try {
    const store = useStore.getState();
    if (typeof store.recordHistory === 'function') {
      store.recordHistory(record, label, { notable });
    }
  } catch (error) {
    logger.warn('[SearchCommands] Failed to record history:', error);
  }
}

async function resolveGroupDescriptor(groupId: number | undefined): Promise<GroupDescriptor> {
  if (typeof groupId === 'number' && typeof tabService.getTabGroup === 'function') {
    try {
      const meta = await tabService.getTabGroup(groupId);
      if (meta) {
        return { title: meta.title || '', color: meta.color || 'grey', collapsed: meta.collapsed === true };
      }
    } catch {
      // Use defaults.
    }
  }
  return { title: '', color: 'grey', collapsed: false };
}

const deleteCommand: CommandFunction = async (
  tabs: Tab[],
  _context: SearchContext
): Promise<CommandResult> => {
  if (tabs.length === 0) {
    return { success: true, affectedCount: 0 };
  }

  const tabIds = tabs
    .map((tab) => parseNumericId(tab.id))
    .filter((id): id is number => id !== null);

  if (tabIds.length === 0) {
    return { success: false, affectedCount: 0, error: 'No valid tab IDs found' };
  }

  try {
    await tabService.closeTabs(tabIds);
    try {
      const store = useStore.getState();
      if (Array.isArray(store.islands)) {
        const entries = await buildRestoreEntries(store.islands, tabIds, { currentTabId: null });
        if (entries.length > 0) {
          recordHistorySafe(
            { type: 'close-tabs', payload: { tabs: entries } },
            entries.length === 1 ? 'Close tab' : `Close ${entries.length} tabs`,
            true
          );
        }
      }
    } catch (error) {
      logger.warn('[SearchCommands] Failed to snapshot closed tabs:', error);
    }
    return { success: true, affectedCount: tabIds.length };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { success: false, affectedCount: 0, error: msg };
  }
};

const saveCommand: CommandFunction = async (
  tabs: Tab[],
  context: SearchContext
): Promise<CommandResult> => {
  if (tabs.length === 0) {
    return { success: true, affectedCount: 0 };
  }

  try {
    const store = useStore.getState();

    let savedCount = 0;
    for (const tab of tabs) {
      const found = findItemInList(store.islands, tab.id);
      if (found && found.item) {
        await store.saveToVault(found.item);
        savedCount++;
      }
    }

    return { success: true, affectedCount: savedCount };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { success: false, affectedCount: 0, error: msg };
  }
};

const freezeCommand: CommandFunction = async (
  tabs: Tab[],
  _context: SearchContext
): Promise<CommandResult> => {
  if (tabs.length === 0) {
    return { success: true, affectedCount: 0 };
  }

  const settings = useStore.getState().appearanceSettings;
  const skipActive = settings?.skipActiveTabOnFreeze !== false;
  const tabsToFreeze = skipActive ? tabs.filter((tab) => !tab.active) : tabs;

  if (tabsToFreeze.length === 0) {
    return { success: true, affectedCount: 0 };
  }

  const tabIds = tabsToFreeze
    .map((tab) => parseNumericId(tab.id))
    .filter((id): id is number => id !== null);

  if (tabIds.length === 0) {
    return { success: false, affectedCount: 0, error: 'No valid tab IDs found' };
  }

  logger.debug('[freezeCommand] Discarding tabs:', tabIds);
  const results = await Promise.allSettled(tabIds.map((id) => tabService.discardTab(id)));
  
  const successful = results.filter((r): r is PromiseFulfilledResult<chrome.tabs.Tab | undefined> => 
    r.status === 'fulfilled' && r.value != null
  );
  const failed = results.filter((r) => (r.status === 'rejected') || (r.status === 'fulfilled' && !r.value));

  const affectedCount = successful.length;
  const errors = failed.map((r): string => {
    if (r.status === 'rejected') return String(r.reason);
    return 'Discard returned null';
  }).filter(Boolean);

  logger.debug('[freezeCommand] Results:', { total: tabIds.length, successful: affectedCount, failed: failed.length, errors });

  if (affectedCount > 0) {
    const frozenIds = results
      .map((result, index) => (result.status === 'fulfilled' && result.value != null ? tabIds[index] : null))
      .filter((id): id is number => id !== null);
    recordHistorySafe(
      { type: 'freeze-tabs', payload: { tabIds: frozenIds } },
      frozenIds.length === 1 ? 'Freeze tab' : `Freeze ${frozenIds.length} tabs`,
      false
    );
  }

  return {
    success: affectedCount > 0,
    affectedCount,
    error: errors.length > 0 ? errors.join('; ') : undefined,
  };
};

const groupCommand: CommandFunction = async (
  tabs: Tab[],
  _context: SearchContext
): Promise<CommandResult> => {
  if (tabs.length === 0) {
    return { success: true, affectedCount: 0 };
  }

  const tabIds = tabs
    .map((tab) => parseNumericId(tab.id))
    .filter((id): id is number => id !== null);

  if (tabIds.length === 0) {
    return { success: false, affectedCount: 0, error: 'No valid tab IDs found' };
  }

  if (tabIds.length < 2) {
    return { success: false, affectedCount: 0, error: 'Need at least 2 tabs to group' };
  }

  try {
    const result = await tabService.consolidateAndGroupTabs(tabIds, { color: 'random' });
    if (!result) {
      return { success: false, affectedCount: 0, error: 'Failed to group tabs' };
    }
    const group = await resolveGroupDescriptor(result.groupId);
    recordHistorySafe(
      {
        type: 'group-tabs',
        payload: { tabIds, group, groupId: result.groupId ?? null },
      },
      'Group tabs',
      true
    );
    return { success: true, affectedCount: result.groupedCount };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { success: false, affectedCount: 0, error: msg };
  }
};

const ungroupCommand: CommandFunction = async (
  tabs: Tab[],
  _context: SearchContext
): Promise<CommandResult> => {
  if (tabs.length === 0) {
    return { success: true, affectedCount: 0 };
  }

  const tabIds = tabs
    .map((tab) => parseNumericId(tab.id))
    .filter((id): id is number => id !== null);

  if (tabIds.length === 0) {
    return { success: false, affectedCount: 0, error: 'No valid tab IDs found' };
  }

  try {
    const store = useStore.getState();
    const entries: UngroupEntry[] = [];
    if (Array.isArray(store.islands)) {
      for (const item of store.islands) {
        if (!isIsland(item)) continue;
        for (const tab of item.tabs) {
          const numericId = parseNumericId(tab.id);
          if (numericId !== null && tabIds.includes(numericId)) {
            entries.push({ tabId: numericId, groupKey: String(item.id), group: groupDescriptorFromIsland(item) });
          }
        }
      }
    }
    await tabService.ungroupTab(tabIds);
    if (entries.length > 0) {
      recordHistorySafe(
        { type: 'ungroup-tabs', payload: { tabs: entries } },
        entries.length === 1 ? 'Ungroup tab' : `Ungroup ${entries.length} tabs`,
        false
      );
    }
    return { success: true, affectedCount: tabIds.length };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { success: false, affectedCount: 0, error: msg };
  }
};

export const COMMAND_IMPLEMENTATIONS: Record<CommandType, CommandFunction> = {
  delete: deleteCommand,
  save: saveCommand,
  freeze: freezeCommand,
  group: groupCommand,
  ungroup: ungroupCommand,
};

export async function executeCommand(
  command: CommandType,
  tabs: Tab[],
  context: SearchContext
): Promise<CommandResult> {
  const impl = COMMAND_IMPLEMENTATIONS[command];
  if (!impl) {
    return { success: false, affectedCount: 0, error: `Unknown command: ${command}` };
  }
  return impl(tabs, context);
}

export async function executeCommandsSequentially(
  commands: CommandType[],
  tabs: Tab[],
  context: SearchContext
): Promise<CommandResult[]> {
  const results: CommandResult[] = [];

  for (const command of commands) {
    const result = await executeCommand(command, tabs, context);
    results.push(result);

    if (!result.success) {
      break;
    }
  }

  return results;
}
