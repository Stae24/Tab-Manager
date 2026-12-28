import { StateCreator } from 'zustand';
import { UniqueIdentifier } from '@dnd-kit/core';
import { Island, Tab, LiveItem, UniversalId, VaultItem } from '../../types/index';
import { tabService } from '../../services/tabService';
import { logger } from '../../utils/logger';
import { parseNumericId, isIsland } from '../utils';
import { initBrowserCapabilities } from '../../utils/browser';
import { normalizeConnectionUrl } from '../../utils/urlNormalization';
import { prepareOptimisticMove } from '../operations/moveItem';
import { CONTAINER_SWITCH_COOLDOWN_MS } from '../../constants';
import { createVaultDiff } from '../commands/vaultDiff';
import {
  buildRestoreEntries,
  closeLiveIsland as closeLiveIslandAction,
  closeLiveTabIds,
  duplicateLiveIsland as duplicateLiveIslandAction,
  duplicateLiveTab,
  freezeLiveTabs as freezeLiveTabsAction,
  getLiveOrderIds,
  groupLiveTabs,
  setTabProperty as setTabPropertyAction,
  ungroupLiveTabs as ungroupLiveTabsAction,
} from '../commands/liveActions';

import type { StoreState } from '../types';

export interface TabSlice {
  islands: LiveItem[];
  isUpdating: boolean;
  pendingRefresh: boolean;
  isRefreshing: boolean;
  pendingOperations: Set<number>;
  supportsGroupCollapse: boolean | null;

  syncLiveTabs: () => Promise<void>;
  setIsUpdating: (val: boolean) => void;
  addPendingOperation: (id: number) => void;
  removePendingOperation: (id: number) => void;
  clearPendingOperations: () => void;
  hasPendingOperations: () => boolean;
  renameGroup: (id: UniversalId, newTitle: string) => Promise<void>;
  toggleLiveGroupCollapse: (id: UniversalId) => Promise<void>;
  initBrowserCapabilities: () => Promise<void>;
  moveItemOptimistically: (activeId: UniqueIdentifier, overId: UniqueIdentifier) => void;
  cancelOptimisticMove: () => void;
  deleteDuplicateTabs: () => Promise<void>;
  sortGroupsToTop: () => Promise<void>;
  groupSearchResults: (tabs: Tab[]) => Promise<void>;
  groupUngroupedTabs: () => Promise<void>;
  closeLiveTabs: (tabIds: number[], label?: string) => Promise<void>;
  closeLiveIsland: (islandId: UniversalId) => Promise<void>;
  freezeTabs: (tabIds: number[], label?: string) => Promise<void>;
  setTabProperty: (tabId: number, property: 'pinned' | 'muted', value: boolean) => Promise<void>;
  ungroupTabs: (tabIds: number[]) => Promise<void>;
  duplicateTab: (tabId: number) => Promise<void>;
  duplicateIsland: (islandId: UniversalId) => Promise<void>;
  groupTabsWithHistory: (tabIds: number[], label?: string) => Promise<{ groupedCount: number; groupId?: number } | undefined>;
}

const optimisticMoveRafId = { current: null as number | null };

export const createTabSlice: StateCreator<StoreState, [], [], TabSlice> = (set, get) => {
  const lastContainerSwitch = { current: null as { activeId: string; timestamp: number } | null };

  return {
  islands: [],
  isUpdating: false,
  pendingRefresh: false,
  isRefreshing: false,
  pendingOperations: new Set<number>(),
  supportsGroupCollapse: null,

  setIsUpdating: (isUpdating) => set({ isUpdating }),

  addPendingOperation: (id: number) => {
    const { pendingOperations } = get();
    const newOps = new Set(pendingOperations);
    newOps.add(id);
    set({ pendingOperations: newOps, isUpdating: true });
  },

  removePendingOperation: (id: number) => {
    const { pendingOperations } = get();
    const newOps = new Set(pendingOperations);
    newOps.delete(id);
    const hasPending = newOps.size > 0;
    set({ pendingOperations: newOps, isUpdating: hasPending });
  },

  clearPendingOperations: () => {
    set({ pendingOperations: new Set<number>(), isUpdating: false });
  },

  hasPendingOperations: () => {
    return get().pendingOperations.size > 0;
  },

  syncLiveTabs: async () => {
    if (get().isUpdating || get().hasPendingOperations()) return;

    let acquiredLock = false;
    set((state: StoreState) => {
      if (state.isRefreshing) return state;
      acquiredLock = true;
      return { isRefreshing: true };
    });
    if (!acquiredLock) return;

    try {
      const entities = await tabService.getLiveTabsAndGroups();
      set({ islands: entities, isRefreshing: false });
    } catch (error) {
      logger.error('TabSlice', 'Failed to sync live tabs:', error);
      set({ isRefreshing: false });
    }
  },

  renameGroup: async (id, newTitle) => {
    const { vault, isUpdating, persistVault, appearanceSettings, islands } = get();
    const idStr = String(id);

    if (idStr.startsWith('vault-')) {
      const beforeVault = vault;
      const newVault = vault.map((item: VaultItem) => {
        if (String(item.id) === idStr && 'tabs' in item) {
          return { ...item, title: newTitle } as VaultItem;
        }
        return item;
      });
      set({ vault: newVault });
      if (!isUpdating) await persistVault(newVault, appearanceSettings.vaultSyncEnabled);
      const afterVault = get().vault;
      if (afterVault !== beforeVault) {
        const diff = createVaultDiff(beforeVault, afterVault);
        if (diff) {
          get().recordHistory({ type: 'vault-diff', payload: diff }, 'Rename vault group');
        }
      }
    } else {
      const numericId = parseNumericId(id);
      if (numericId !== null) {
        const island = islands.find((item) => String(item.id) === idStr && isIsland(item));
        const before = island && isIsland(island) ? island.title : '';
        const success = await tabService.updateTabGroup(numericId, { title: newTitle });
        if (success === true && before !== newTitle) {
          get().recordHistory(
            { type: 'rename-group', payload: { groupId: numericId, before, after: newTitle } },
            'Rename group'
          );
        }
      }
    }
  },

  toggleLiveGroupCollapse: async (id) => {
    const { islands, setIsUpdating, supportsGroupCollapse } = get();
    const idStr = String(id);
    const numericId = parseNumericId(id);

    if (idStr.startsWith('vault-') || numericId === null) return;

    if (supportsGroupCollapse === false) {
      return;
    }

    const targetIsland = islands.find((i: LiveItem) => String(i.id) === idStr && 'tabs' in i);
    if (!targetIsland) return;

    const targetTitle = isIsland(targetIsland) ? targetIsland.title : '';
    const newCollapsedState = !(targetIsland as Island).collapsed;

    const newIslands = islands.map((item: LiveItem) => {
      if (String(item.id) === idStr && 'tabs' in item) {
        return { ...item, collapsed: newCollapsedState };
      }
      return item;
    });
    set({ islands: newIslands });

    setIsUpdating(true);
    let success = false;
    try {
      success = await tabService.updateTabGroupCollapse(numericId, newCollapsedState);
    } catch (error) {
      logger.error('TabSlice', `[toggleLiveGroupCollapse] Failed to update group ${numericId}:`, error);
    } finally {
      setIsUpdating(false);
    }

    if (!success) {
      // Revert against the latest state so concurrent updates are not clobbered
      const latestIslands = get().islands;
      const revertIslands = latestIslands.map((item: LiveItem) => {
        if (String(item.id) === idStr && 'tabs' in item) {
          return { ...item, collapsed: !newCollapsedState };
        }
        return item;
      });
      set({ islands: revertIslands });
    } else {
      get().recordHistory(
        {
          type: 'collapse-group',
          payload: { groupId: numericId, before: !newCollapsedState, after: newCollapsedState },
        },
        `${newCollapsedState ? 'Collapse' : 'Expand'} group${targetTitle ? ` "${targetTitle}"` : ''}`
      );
    }
  },

  initBrowserCapabilities: async () => {
    const { supportsGroupCollapse } = get();
    if (supportsGroupCollapse !== null) return;

    try {
      const supported = await initBrowserCapabilities();
      set({ supportsGroupCollapse: supported });

      if (supported) {
        logger.info('TabSlice', '[initBrowserCapabilities] Browser supports group collapse');
      } else {
        logger.info('TabSlice', '[initBrowserCapabilities] Browser does NOT support group collapse');
      }
    } catch (error) {
      logger.error('TabSlice', '[initBrowserCapabilities] error:', error);
      set({ supportsGroupCollapse: false });
    }
  },

  moveItemOptimistically: (() => {
    const pendingId = { current: null as UniqueIdentifier | null };
    const pendingOverId = { current: null as UniqueIdentifier | null };

    return (activeId: UniqueIdentifier, overId: UniqueIdentifier) => {
      if (optimisticMoveRafId.current !== null) {
        pendingId.current = activeId;
        pendingOverId.current = overId;
        return;
      }

      pendingId.current = activeId;
      pendingOverId.current = overId;

      optimisticMoveRafId.current = requestAnimationFrame(() => {
        const activeIdVal = pendingId.current;
        const overIdVal = pendingOverId.current;

        pendingId.current = null;
        pendingOverId.current = null;
        optimisticMoveRafId.current = null;

        if (activeIdVal === null || overIdVal === null) {
          return;
        }

        const { islands, vault } = get();

        const moveData = prepareOptimisticMove(islands, vault, activeIdVal, overIdVal);

        if (!moveData) return;

        const { result, active, target } = moveData;
        const isContainerSwitch = String(active.containerId) !== String(target.targetContainerId);

        if (isContainerSwitch) {
          const now = performance.now();
          const last = lastContainerSwitch.current;
          const activeIdStr = String(activeIdVal);
          if (last && last.activeId === activeIdStr && now - last.timestamp < CONTAINER_SWITCH_COOLDOWN_MS) {
            return;
          }
          lastContainerSwitch.current = { activeId: activeIdStr, timestamp: now };
        }

        if (result.isLive) {
          set({ islands: result.newIslands });
        } else {
          set({ vault: result.newVault });
        }
      });
    };
  })(),

  cancelOptimisticMove: () => {
    if (optimisticMoveRafId.current !== null) {
      cancelAnimationFrame(optimisticMoveRafId.current);
      optimisticMoveRafId.current = null;
    }
    lastContainerSwitch.current = null;
  },

  deleteDuplicateTabs: async () => {
    try {
      const currentTabs = await tabService.getCurrentWindowTabs();
      const urlMap = new Map<string, chrome.tabs.Tab[]>();
      currentTabs.forEach((tab: chrome.tabs.Tab) => {
        const urlString = tab.url || tab.pendingUrl;
        if (urlString) {
          const normalized = normalizeConnectionUrl(urlString);
          if (normalized) {
            const existing = urlMap.get(normalized) || [];
            urlMap.set(normalized, [...existing, tab]);
          }
        }
      });

      const toCloseIds = new Set<number>();
      urlMap.forEach((group: chrome.tabs.Tab[]) => {
        if (group.length > 1) {
          group.sort((a, b) => (a.index || 0) - (b.index || 0));
          const activeTab = group.find(t => t.active);
          const keepTab = activeTab || group[0];
          group.forEach(tab => {
            if (tab.id !== keepTab.id && typeof tab.id === 'number') {
              toCloseIds.add(tab.id);
            }
          });
        }
      });

      if (toCloseIds.size === 0) return;

      const idsArray = Array.from(toCloseIds);
      const entries = await buildRestoreEntries(get().islands, idsArray, { currentTabId: null });
      await tabService.closeTabs(idsArray);
      if (entries.length > 0) {
        get().recordHistory(
          { type: 'close-tabs', payload: { tabs: entries } },
          `Delete ${entries.length} duplicate ${entries.length === 1 ? 'tab' : 'tabs'}`,
          { notable: true }
        );
      }
      await get().syncLiveTabs();
    } catch (error) {
      logger.error('TabSlice', "[Deduplicator] Fatal error during deduplication:", error);
    }
  },

  sortGroupsToTop: async () => {
    if (get().isUpdating) return;

    const { islands, appearanceSettings, setIsUpdating, syncLiveTabs } = get();

    const pinned = islands.filter((i: LiveItem): i is Tab => !isIsland(i) && !!(i as Tab).pinned);
    let groups = islands.filter(isIsland) as Island[];
    const loose = islands.filter((i: LiveItem): i is Tab => !isIsland(i) && !(i as Tab).pinned);

    if (appearanceSettings.sortGroupsByCount) {
      groups = [...groups].sort((a, b) => (b.tabs?.length || 0) - (a.tabs?.length || 0));
    }

    const sorted = [...pinned, ...groups, ...loose];
    if (sorted.every((item: LiveItem, idx: number) => item.id === islands[idx]?.id)) return;

    const beforeOrder = getLiveOrderIds(islands);
    const afterOrder = sorted.map((item) => String(item.id));

    setIsUpdating(true);
    try {
      let currentIdx = 0;
      let movedCount = 0;
      for (const item of sorted) {
        const numericId = parseNumericId(item.id);
        if (numericId === null) {
          currentIdx += isIsland(item) ? (item.tabs?.length || 0) : 1;
          continue;
        }

        try {
          if (isIsland(item)) {
            await tabService.moveIsland(numericId, currentIdx);
            currentIdx += item.tabs?.length || 0;
          } else {
            await tabService.moveTab(numericId, currentIdx);
            currentIdx += 1;
          }
          movedCount += 1;
        } catch (itemError) {
          logger.warn('TabSlice', `[Sorter] Failed to move item ${item.id}:`, itemError);
          currentIdx += isIsland(item) ? (item.tabs?.length || 0) : 1;
        }
      }
      if (movedCount > 0) {
        get().recordHistory(
          { type: 'order-live', payload: { before: beforeOrder, after: afterOrder } },
          'Sort groups'
        );
      }
      await syncLiveTabs();
    } finally {
      setIsUpdating(false);
    }
  },

  groupSearchResults: async (tabs: Tab[]) => {
    const { setIsUpdating } = get();
    const numericIds = tabs.map(t => parseNumericId(t.id)).filter((id): id is number => id !== null);
    setIsUpdating(true);
    try {
      await groupLiveTabs(numericIds, 'Group search results', get);
    } finally {
      setIsUpdating(false);
    }
  },

  groupUngroupedTabs: async () => {
    const { setIsUpdating, islands } = get();
    const ungroupedTabIds = islands
      .filter((item: LiveItem): item is Tab => !('tabs' in item))
      .filter((tab: Tab) => !tab.pinned)
      .map((tab: Tab) => parseNumericId(tab.id))
      .filter((id: number | null): id is number => id !== null);

    if (ungroupedTabIds.length < 2) return;
    setIsUpdating(true);
    try {
      await groupLiveTabs(ungroupedTabIds, 'Group ungrouped tabs', get);
    } finally {
      setIsUpdating(false);
    }
  },

  closeLiveTabs: (tabIds, label) => closeLiveTabIds(tabIds, label, get),

  closeLiveIsland: (islandId) => closeLiveIslandAction(islandId, get),

  freezeTabs: (tabIds, label) => freezeLiveTabsAction(tabIds, label, get),

  setTabProperty: (tabId, property, value) => setTabPropertyAction(tabId, property, value, get),

  ungroupTabs: (tabIds) => ungroupLiveTabsAction(tabIds, get),

  duplicateTab: (tabId) => duplicateLiveTab(tabId, get),

  duplicateIsland: (islandId) => duplicateLiveIslandAction(islandId, get),

  groupTabsWithHistory: (tabIds, label) => groupLiveTabs(tabIds, label ?? 'Group tabs', get)
  };
};
