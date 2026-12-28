import { Island, LiveItem, Tab, VaultTab } from '../../types/index';
import { TabRestoreEntry, TabRestoreSnapshot } from './types';

export function isTabLike(item: LiveItem): item is Tab {
  return !('tabs' in item);
}

export function createTabSnapshot(
  tab: Tab,
  group?: TabRestoreSnapshot['group']
): TabRestoreSnapshot {
  return {
    title: tab.title || 'Untitled',
    url: tab.url || '',
    favicon: tab.favicon || '',
    pinned: tab.pinned === true,
    muted: tab.muted === true,
    discarded: tab.discarded === true,
    active: false,
    index: typeof tab.index === 'number' ? tab.index : undefined,
    windowId: typeof tab.windowId === 'number' ? tab.windowId : undefined,
    group: group ?? null,
  };
}

export function groupDescriptorFromIsland(island: Island): NonNullable<TabRestoreSnapshot['group']> {
  return {
    key: String(island.id),
    title: island.title || '',
    color: island.color || 'grey',
    collapsed: island.collapsed === true,
  };
}

export function createTabRestoreEntry(
  tab: Tab,
  group?: TabRestoreSnapshot['group'],
  currentTabId: number | null = null
): TabRestoreEntry {
  return {
    snapshot: createTabSnapshot(tab, group),
    currentTabId,
    historyTabId: currentTabId ?? parseTabNumericId(tab.id),
  };
}

export function snapshotsForLiveTabs(
  islands: LiveItem[],
  tabIds: number[],
  currentTabId: number | null
): TabRestoreEntry[] {
  const wanted = new Set(tabIds.map(String));
  const entries: TabRestoreEntry[] = [];

  for (const item of islands) {
    if ('tabs' in item) {
      const group = groupDescriptorFromIsland(item);
      for (const tab of item.tabs) {
        const numericId = parseTabNumericId(tab.id);
        if (numericId !== null && wanted.has(String(numericId))) {
          entries.push(createTabRestoreEntry(tab, group, currentTabId));
        }
      }
    } else {
      const numericId = parseTabNumericId(item.id);
      if (numericId !== null && wanted.has(String(numericId))) {
        entries.push(createTabRestoreEntry(item, null, currentTabId));
      }
    }
  }

  return entries;
}

export function snapshotsForLiveItem(item: LiveItem, currentTabId: number | null): TabRestoreEntry[] {
  if ('tabs' in item) {
    const group = groupDescriptorFromIsland(item);
    return item.tabs.map((tab) => createTabRestoreEntry(tab, group, currentTabId));
  }
  return [createTabRestoreEntry(item, null, currentTabId)];
}

export function createVaultTabRestoreEntry(
  vaultTab: VaultTab,
  group: TabRestoreSnapshot['group'],
  currentTabId: number | null
): TabRestoreEntry {
  return {
    snapshot: {
      title: vaultTab.title || 'Untitled',
      url: vaultTab.url || '',
      favicon: vaultTab.favicon || '',
      pinned: vaultTab.wasPinned === true,
      muted: vaultTab.wasMuted === true,
      discarded: false,
      active: false,
      group: group ?? null,
    },
    currentTabId,
    historyTabId: currentTabId,
  };
}

function parseTabNumericId(id: Tab['id']): number | null {
  if (typeof id === 'number') return id;
  const match = String(id).match(/^live-tab-(\d+)$/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}
