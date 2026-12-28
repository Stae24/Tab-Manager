import type { LiveItem, Tab, UniversalId } from '../types/index';
import { isIsland, parseNumericId } from '../store/utils';

export interface ShownTabResult {
  tab: Tab;
}

export function getShownLiveTabs(
  islands: LiveItem[] | null | undefined,
  isSearchMode: boolean,
  searchResults: ShownTabResult[] | null | undefined
): Tab[] {
  if (isSearchMode) {
    return (searchResults ?? []).map((r) => r.tab);
  }

  const tabs: Tab[] = [];
  for (const item of islands ?? []) {
    if (!item) continue;
    if (isIsland(item)) {
      tabs.push(...(item.tabs ?? []));
    } else {
      tabs.push(item as Tab);
    }
  }
  return tabs;
}

export interface BulkTabFilterOptions {
  excludeTabId?: UniversalId;
  excludeGroupTabIds?: Set<string>;
  skipPinned: boolean;
  skipActive: boolean;
  skipDiscarded: boolean;
}

export function filterTabsForBulkAction(tabs: Tab[], options: BulkTabFilterOptions): Tab[] {
  const excludedIds = new Set<string>();
  if (options.excludeGroupTabIds) {
    options.excludeGroupTabIds.forEach((id) => excludedIds.add(id));
  }
  if (options.excludeTabId !== undefined) {
    excludedIds.add(String(options.excludeTabId));
  }

  return tabs.filter((tab) => {
    if (excludedIds.has(String(tab.id))) return false;
    if (options.skipPinned && tab.pinned) return false;
    if (options.skipActive && tab.active) return false;
    if (options.skipDiscarded && tab.discarded) return false;
    return true;
  });
}

export function toNumericIds(tabs: Tab[]): number[] {
  return tabs
    .map((tab) => parseNumericId(tab.id))
    .filter((id): id is number => id !== null);
}
