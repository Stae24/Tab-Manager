import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { GripVertical } from 'lucide-react';

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
  DragCancelEvent,
  UniqueIdentifier,
  MeasuringStrategy,
  defaultDropAnimationSideEffects,
  CollisionDetection
} from '@dnd-kit/core';

import {
  sortableKeyboardCoordinates
} from '@dnd-kit/sortable';
import { createCollisionDetection } from './dnd/collisionDetection';
import { Sidebar } from './Sidebar';
import { LivePanel } from './LivePanel';
import { VaultPanel } from './VaultPanel';
import { Island } from './Island';
import { TabCard } from './TabCard';
import { QuotaExceededModal, QuotaExceededAction } from './QuotaExceededModal';
import { TransferDialog } from './TransferDialog';
import { useStore, parseNumericId, findItemInList, isVaultId } from '../store/useStore';
import { isSearchActive } from '../search';
import { cn } from '../utils/cn';
import { tabService } from '../services/tabService';

const { closeTab, closeTabs, createIsland } = tabService;
import { messageService } from '../services/messageService';
import { Island as IslandType, Tab as TabType, UniversalId, LiveItem, VaultItem } from '../types/index';
import { ErrorBoundary } from './ErrorBoundary';
import { logger } from '../utils/logger';
import { HistoryToast } from './HistoryToast';
import { PointerPositionProvider } from '../contexts/PointerPositionContext';
import {
  DND_ACTIVATION_DISTANCE,
  DIVIDER_POSITION_MIN,
  DIVIDER_POSITION_MAX,
  DROP_ANIMATION_DURATION_DEFAULT_MS,
  TAB_GAP_DEFAULT
} from '../constants';

type DragData =
  | { type: 'island'; island: IslandType }
  | { type: 'tab'; tab: TabType };

const DragOverlayContent = React.memo(({ activeItem }: { activeItem: DragData }) => {
  if (activeItem.type === 'island') {
    return <Island island={activeItem.island} isOverlay />;
  }
  return <TabCard tab={activeItem.tab} isOverlay />;
});

const BOTTOM_ZONES = ['live-bottom', 'vault-bottom'];

function waitForNextRefresh(timeoutMs = 1000): Promise<void> {
  return new Promise((resolve) => {
    let unsubscribe: (() => void) | null = null;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe?.();
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    unsubscribe = messageService.onMessage((message) => {
      if (message.type === 'REFRESH_TABS') {
        finish();
      }
    });
  });
}

export const Dashboard: React.FC = () => {
  const isDarkMode = useStore(state => state.isDarkMode);
  const islands = useStore(state => state.islands);
  const vault = useStore(state => state.vault);
  const moveToVault = useStore(state => state.moveToVault);
  const saveToVault = useStore(state => state.saveToVault);
  const restoreFromVault = useStore(state => state.restoreFromVault);
  const dividerPosition = useStore(state => state.dividerPosition);
  const setDividerPosition = useStore(state => state.setDividerPosition);
  const removeFromVault = useStore(state => state.removeFromVault);
  const moveItemOptimistically = useStore(state => state.moveItemOptimistically);
  const cancelOptimisticMove = useStore(state => state.cancelOptimisticMove);
  const renameGroup = useStore(state => state.renameGroup);
  const createVaultGroup = useStore(state => state.createVaultGroup);
  const toggleVaultGroupCollapse = useStore(state => state.toggleVaultGroupCollapse);
  const toggleLiveGroupCollapse = useStore(state => state.toggleLiveGroupCollapse);
  const deleteDuplicateTabs = useStore(state => state.deleteDuplicateTabs);
  const sortGroupsToTop = useStore(state => state.sortGroupsToTop);
  const sortVaultGroupsToTop = useStore(state => state.sortVaultGroupsToTop);
  const deleteVaultDuplicates = useStore(state => state.deleteVaultDuplicates);
  const deleteEmptyVaultGroups = useStore(state => state.deleteEmptyVaultGroups);
  const showVault = useStore(state => state.showVault);
  const isRenaming = useStore(state => state.isRenaming);
  const appearanceSettings = useStore(state => state.appearanceSettings);

  const collisionDetection = useMemo<CollisionDetection>(() => {
    return createCollisionDetection(
      BOTTOM_ZONES,
      () => useStore.getState().appearanceSettings.tabGap ?? TAB_GAP_DEFAULT,
      () => useStore.getState().appearanceSettings.disableProximityGap === true
    );
  }, []);

  const effectiveSyncEnabled = useStore(state => state.effectiveSyncEnabled);
  const syncRecovered = useStore(state => state.syncRecovered);
  const clearSyncRecovered = useStore(state => state.clearSyncRecovered);
  const vaultQuota = useStore(state => state.vaultQuota);
  const quotaExceededPending = useStore(state => state.quotaExceededPending);
  const clearQuotaExceeded = useStore(state => state.clearQuotaExceeded);
  const setVaultSyncEnabled = useStore(state => state.setVaultSyncEnabled);
  const groupSearchResults = useStore(state => state.groupSearchResults);
  const compressionTier = useStore(state => state.compressionTier);
  const showCompressionWarning = useStore(state => state.showCompressionWarning);
  const dismissCompressionWarning = useStore(state => state.dismissCompressionWarning);
  const showSyncDisabledWarning = useStore(state => state.showSyncDisabledWarning);
  const dismissSyncDisabledWarning = useStore(state => state.dismissSyncDisabledWarning);

  useEffect(() => {
    logger.debug('Dashboard', 'Sync state:', {
      effectiveSyncEnabled,
      appearanceVaultSyncEnabled: appearanceSettings?.vaultSyncEnabled,
      vaultLength: vault?.length,
      vaultQuotaWarningLevel: vaultQuota?.warningLevel
    });
  }, [effectiveSyncEnabled, appearanceSettings?.vaultSyncEnabled, vault?.length, vaultQuota?.warningLevel]);
  const groupUngroupedTabs = useStore(state => state.groupUngroupedTabs);
  const showAppearancePanel = useStore(state => state.showAppearancePanel);
  const showTransferDialog = useStore(state => state.showTransferDialog);
  const transferDialogTab = useStore(state => state.transferDialogTab);
  const closeTransferDialog = useStore(state => state.closeTransferDialog);
  const executeCommand = useStore(state => state.executeCommand);
  const isCommandRunning = useStore(state => state.isCommandRunning ?? false);
  const addPendingOperation = useStore(state => state.addPendingOperation);
  const removePendingOperation = useStore(state => state.removePendingOperation);
  const clearPendingOperations = useStore(state => state.clearPendingOperations);

  const [isResizing, setIsResizing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [activeItem, setActiveItem] = useState<DragData | null>(null);
  const [isDraggingVaultItem, setIsDraggingVaultItem] = useState(false);
  const [isDraggingGroup, setIsDraggingGroup] = useState(false);
  const [isCreatingIsland, setIsCreatingIsland] = useState(false);
  const [creatingTabId, setCreatingTabId] = useState<UniversalId | null>(null);
  const [dragStartInfo, setDragStartInfo] = useState<{
    index: number;
    containerId: UniqueIdentifier;
    groupId: number;
    windowId: number;
  } | null>(null);

   const inFlightCount = useRef(0);
   const preDragSnapshot = useRef<{ islands: LiveItem[]; vault: VaultItem[] } | null>(null);
   const isUnmounted = useRef(false);
   const containerRef = useRef<HTMLDivElement>(null);

  const vaultTabCount = useMemo(() => {
    return (vault || []).reduce((acc, i) => {
      if (!i) return acc;
      if ('tabs' in i && i.tabs) return acc + i.tabs.length;
      return acc + 1;
    }, 0);
  }, [vault]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: DND_ACTIVATION_DISTANCE }
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleQuotaExceededAction = useCallback(async (action: QuotaExceededAction) => {
    try {
      if (action === 'switch-local') {
        await setVaultSyncEnabled(false);
      }
    } catch (error) {
      logger.error('Dashboard', 'Failed to apply quota action:', error);
    } finally {
      clearQuotaExceeded();
    }
  }, [setVaultSyncEnabled, clearQuotaExceeded]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsResizing(true);
    e.preventDefault();
  };

   useEffect(() => {
     const handleMouseMove = (e: MouseEvent) => {
       if (!isResizing || !containerRef.current) return;
       const rect = containerRef.current.getBoundingClientRect();
       const percentage = ((e.clientX - rect.left) / rect.width) * 100;
       setDividerPosition(Math.max(DIVIDER_POSITION_MIN, Math.min(DIVIDER_POSITION_MAX, percentage)));
     };
     const handleMouseUp = () => {
       setIsResizing(false);
       document.body.style.cursor = '';
       document.body.style.userSelect = '';
     };
     if (isResizing) {
       document.body.style.cursor = 'ew-resize';
       document.body.style.userSelect = 'none';
       window.addEventListener('mousemove', handleMouseMove);
       window.addEventListener('mouseup', handleMouseUp);
     }
     return () => {
       window.removeEventListener('mousemove', handleMouseMove);
       window.removeEventListener('mouseup', handleMouseUp);
     };
   }, [isResizing, setDividerPosition]);

  useEffect(() => {
    isUnmounted.current = false;
    return () => {
      isUnmounted.current = true;
      cancelOptimisticMove();
      if (inFlightCount.current === 0) {
        clearPendingOperations();
      }
    };
  }, [clearPendingOperations, cancelOptimisticMove]);

  const handleTabClick = async (tabId: UniversalId) => {
    const numericId = parseNumericId(tabId);
    if (numericId !== null) {
      try {
        await tabService.activateTab(numericId);
      } catch (e) {
        logger.error('Dashboard', 'Failed to activate tab:', e);
      }
    }
  };

  const handleDeleteTab = async (tabId: UniversalId) => {
    const numericId = parseNumericId(tabId);
    if (numericId !== null) {
      try {
        const store = useStore.getState();
        if (typeof store.closeLiveTabs === 'function') {
          await store.closeLiveTabs([numericId], 'Close tab');
        } else {
          await closeTab(numericId);
        }
      } catch (error) {
        logger.error('Dashboard', 'Failed to close tab:', error);
        return;
      }
      const { parsedQuery, searchResults, setSearchResults } = useStore.getState();
      if (parsedQuery && isSearchActive(parsedQuery)) {
        const filtered = searchResults.filter(r => String(r.tab.id) !== String(tabId));
        setSearchResults(filtered);
      }
    }
  };

  const handleDeleteIsland = async (islandId: UniversalId) => {
    const island = islands.find(i => String(i.id) === String(islandId));
    if (island && 'tabs' in island) {
      const tabIds = island.tabs.map(t => parseNumericId(t.id)).filter((id): id is number => id !== null);
      if (tabIds.length > 0) {
        try {
          const store = useStore.getState();
          if (typeof store.closeLiveIsland === 'function') {
            await store.closeLiveIsland(islandId);
          } else {
            await closeTabs(tabIds);
          }
        } catch (error) {
          logger.error('Dashboard', 'Failed to close island tabs:', error);
          return;
        }
        const { parsedQuery, searchResults, setSearchResults } = useStore.getState();
        if (parsedQuery && isSearchActive(parsedQuery)) {
          const closedIdSet = new Set(tabIds.map(String));
          const filtered = searchResults.filter(r => !closedIdSet.has(String(r.tab.id)));
          setSearchResults(filtered);
        }
      }
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as DragData | undefined;
    if (data) setActiveItem(data);

    const { islands, vault } = useStore.getState();
    preDragSnapshot.current = { islands, vault };

    const found = findItemInList(islands, event.active.id) || findItemInList(vault, event.active.id);
    if (found) {
      const { item, index, containerId } = found;
      const isIslandItem = 'tabs' in item;
      setDragStartInfo({
        index,
        containerId,
        groupId: isIslandItem ? -1 : (item as TabType).groupId ?? -1,
        windowId: isIslandItem
          ? ((item as IslandType).tabs[0]?.windowId ?? -1)
          : (item as TabType).windowId ?? -1
      });

      // Add to pending operations to block background sync during drag
      const numericId = parseNumericId(event.active.id);
      if (numericId !== null) {
        addPendingOperation(numericId);
      }
    } else {
      setDragStartInfo(null);
    }

    const isGroup = data && 'island' in data && data.type === 'island';
    setIsDraggingGroup(!!isGroup);

    const isVault = isVaultId(event.active.id) ||
      (data?.type === 'island' && isVaultId(data.island.id)) ||
      (data?.type === 'tab' && isVaultId(data.tab.id));

    setIsDraggingVaultItem(isVault);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;
    const activeId = active.id;
    const overId = over.id;
    if (String(activeId) === String(overId)) return;

    if (overId === 'create-island-dropzone') return;

    const overIdStr = String(overId);
    // Hovering a live proximity gap must not optimistically ungroup the tab: doing so
    // removes the gap row under the pointer and makes the seam indicator flicker/disappear.
    // Let handleDragEnd place the live tab at the seam on drop.
    if (overIdStr.startsWith('live-gap-')) return;

    moveItemOptimistically(activeId, overId);
  };

  const handleDragCancel = (event: DragCancelEvent) => {
    const activeId = event.active.id;
    const numericActiveId = parseNumericId(activeId);

    if (preDragSnapshot.current) {
      const { islands, vault } = preDragSnapshot.current;
      useStore.setState({ islands, vault });
      preDragSnapshot.current = null;
    }

    if (numericActiveId !== null) {
      removePendingOperation(numericActiveId);
    }

    setActiveItem(null);
    setIsDraggingVaultItem(false);
    setIsDraggingGroup(false);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = active.id;
    const numericActiveId = parseNumericId(activeId);

    inFlightCount.current += 1;

    // Ensure we clean up pending operation on drag end
    const cleanupPendingOperation = () => {
      if (isUnmounted.current && inFlightCount.current === 0) {
        clearPendingOperations();
        return;
      }
      if (numericActiveId !== null) {
        removePendingOperation(numericActiveId);
      }
      inFlightCount.current -= 1;

      if (isUnmounted.current && inFlightCount.current === 0) {
        clearPendingOperations();
      }
    };

    setActiveItem(null);
    setIsDraggingVaultItem(false);
    setIsDraggingGroup(false);

    if (!over) {
      if (preDragSnapshot.current) {
        const { islands, vault } = preDragSnapshot.current;
        useStore.setState({ islands, vault });
        preDragSnapshot.current = null;
      }
      cleanupPendingOperation();
      return;
    }

    const overId = over.id;

    const { islands: finalIslands, vault: finalVault } = useStore.getState();

    const activeIdStr = activeId.toString();
    const overIdStr = overId.toString();
    const isVaultSource = isVaultId(activeId);

    const isVaultTarget = overIdStr === 'vault-dropzone' || overIdStr === 'vault-bottom' || isVaultId(overId);

    if (isVaultSource && isVaultTarget) {
      await useStore.getState().reorderVault(finalVault);
      cleanupPendingOperation();
      return;
    }

    if (!isVaultSource && isVaultTarget) {
      if (activeId) {
        await moveToVault(activeId);
      }
      cleanupPendingOperation();
      return;
    }


    if (overIdStr === 'create-island-dropzone' && !isVaultSource) {
      const dragData = event.active.data?.current as DragData | undefined;

      if (!dragData || dragData.type !== 'tab') {
        logger.warn('[Dashboard] Create-island dropzone only accepts tab drags. Received:', dragData?.type ?? 'unknown');
        cleanupPendingOperation();
        return;
      }

      const tabId = parseNumericId(dragData.tab.id);

      if (tabId === null) {
        logger.error('[Dashboard] Could not resolve Tab ID from tab payload:', dragData.tab.id);
        cleanupPendingOperation();
        return;
      }

      let started = false;

      try {
        const tab = await tabService.getTab(tabId);
        if (tab.pinned) {
          logger.warn('Dashboard', 'Cannot create island from pinned tab');
          cleanupPendingOperation();
          return;
        }

        setIsCreatingIsland(true);
        setCreatingTabId(tabId);

        try {
          await messageService.send({ type: 'START_ISLAND_CREATION' });
          started = true;
        } catch (sendError) {
          logger.error('Dashboard', 'START_ISLAND_CREATION sendMessage failed:', sendError);
        }

        logger.debug('Dashboard', `Creating island for tab: ${tabId}`);

        // Register the refresh listener before creation so no REFRESH_TABS message is missed.
        const refreshPromise = waitForNextRefresh();
        const groupId = await createIsland([tabId], undefined, 'blue' as chrome.tabGroups.Color);

        if (groupId) {
          logger.info('Dashboard', `Created island ${groupId} for tab: ${tabId}`);
          const store = useStore.getState();
          if (typeof store.recordHistory === 'function') {
            store.recordHistory(
              {
                type: 'group-tabs',
                payload: {
                  tabIds: [tabId],
                  group: { title: '', color: 'blue', collapsed: false },
                  groupId,
                },
              },
              'Create group',
              { notable: true }
            );
          }
        } else {
          logger.error('Dashboard', `createIsland returned null for tab: ${tabId}`);
        }

        if (started) {
          try {
            await messageService.send({ type: 'END_ISLAND_CREATION' });
          } catch (sendError) {
            logger.error('Dashboard', 'END_ISLAND_CREATION sendMessage failed:', sendError);
          }
        }

        await refreshPromise;
      } catch (e) {
        logger.error('Dashboard', 'Island creation failed:', e);
      } finally {
        setIsCreatingIsland(false);
        setCreatingTabId(null);
        cleanupPendingOperation();
      }
      return;
    }

    if (!isVaultSource && !isVaultTarget && overIdStr !== 'create-island-dropzone') {
      setIsLoading(true);

      try {
        let browserIndex = 0;
        let targetItem: LiveItem | null = null;
        let targetIslandId: UniversalId | null = null;
        let isMovingGroup = false;
        const isLiveEndTarget = overIdStr === 'live-bottom' || overIdStr === 'live-panel-dropzone';
        const dragData = event.active.data?.current as DragData | undefined;

        if (isLiveEndTarget) {
          let totalTabs = 0;
          for (const item of finalIslands) {
            totalTabs += 'tabs' in item && item.tabs ? item.tabs.length : 1;
          }

          if (dragData?.type === 'island') {
            const activeIsland = finalIslands.find((item) =>
              String(item.id) === activeIdStr && 'tabs' in item
            );
            if (!activeIsland || !('tabs' in activeIsland)) {
              cleanupPendingOperation();
              return;
            }
            targetItem = activeIsland;
            isMovingGroup = true;
            browserIndex = Math.max(0, totalTabs - (activeIsland.tabs.length || 0));
          } else if (dragData?.type === 'tab') {
            targetItem = dragData.tab;
            browserIndex = Math.max(0, totalTabs - 1);
          }
        } else if (overIdStr.startsWith('live-gap-')) {
          const gapIndex = parseInt(overIdStr.split('-')[2], 10);
          let foundActive = false;
          let count = 0;
          for (const item of finalIslands) {
            if (String(item.id) === activeIdStr) {
              targetItem = item;
              isMovingGroup = 'tabs' in item;
              targetIslandId = null;
              browserIndex = count;
              foundActive = true;
              break;
            }
            if ('tabs' in item && item.tabs) {
              count += item.tabs.length;
            } else {
              count += 1;
            }
          }
          if (!foundActive && !isNaN(gapIndex) && dragData?.type === 'tab') {
            targetItem = dragData.tab;
            isMovingGroup = false;
            targetIslandId = null;
            let countBeforeGap = 0;
            for (let i = 0; i < Math.min(gapIndex, finalIslands.length); i += 1) {
              const item = finalIslands[i];
              if ('tabs' in item && item.tabs) {
                countBeforeGap += item.tabs.length;
                if (item.tabs.some((tab) => String(tab.id) === activeIdStr)) {
                  countBeforeGap -= 1;
                }
              } else {
                countBeforeGap += 1;
              }
            }
            browserIndex = countBeforeGap;
          }
        } else {
          // Find the drop target (overId) position, not the source position
          for (const item of finalIslands) {
            if (String(item.id) === String(overId)) {
              targetItem = item;
              isMovingGroup = 'tabs' in item;
              break;
            }

            if ('tabs' in item && item.tabs) {
              const nestedIndex = item.tabs.findIndex((t: TabType) => String(t.id) === String(overId));
              if (nestedIndex !== -1) {
                targetItem = item.tabs[nestedIndex];
                targetIslandId = item.id;
                isMovingGroup = false;
                browserIndex += nestedIndex;
                break;
              }
              browserIndex += item.tabs.length;
            } else {
              browserIndex += 1;
            }
          }
        }

        if (!targetItem) {
          cleanupPendingOperation();
          return;
        }

        if (isMovingGroup) {
          const numericGroupId = parseNumericId(targetItem.id);
          if (numericGroupId !== null && dragStartInfo) {
            addPendingOperation(numericGroupId);
            await executeCommand({
              type: 'move-island',
              payload: {
                islandId: numericGroupId,
                fromIndex: dragStartInfo.index,
                toIndex: browserIndex,
                fromWindowId: dragStartInfo.windowId,
                toWindowId: dragStartInfo.windowId
              }
            });
          }
        } else {
          const tabId = parseNumericId(activeId);
          if (tabId !== null && dragStartInfo) {
            addPendingOperation(tabId);
            const toGroupId = targetIslandId ? parseNumericId(targetIslandId) : -1;
            const dragTab = dragData?.type === 'tab' ? dragData.tab : null;
            await executeCommand({
              type: 'move-tab',
              payload: {
                tabId,
                fromIndex: dragStartInfo.index,
                toIndex: browserIndex,
                fromGroupId: dragStartInfo.groupId,
                toGroupId: toGroupId ?? -1,
                fromWindowId: dragStartInfo.windowId,
                toWindowId: dragStartInfo.windowId,
                fingerprint: dragTab?.url ? { url: dragTab.url, title: dragTab.title } : undefined
              }
            });
          }
        }

      } finally {
        setIsLoading(false);
      }
      cleanupPendingOperation();
      return;
    }


    if (isVaultSource && !isVaultTarget) {
      setIsLoading(true);

      try {
        if (activeId) {
          await restoreFromVault(activeId);
        }
      } finally {
        setIsLoading(false);
      }
      cleanupPendingOperation();
      return;
    }

    // Fallback cleanup for any other exit paths
    cleanupPendingOperation();
  };

  const safeHandleDragEnd = async (event: DragEndEvent) => {
    try {
      await handleDragEnd(event);
    } catch (error) {
      logger.error('Dashboard', 'Drag end failed:', error);
    }
  };

  return (
    <div
      id="dashboard-container"
      className={cn('flex flex-col select-none overflow-hidden fixed top-0 left-0 z-0 bg-gx-dark text-gx-text', isDarkMode ? 'dark' : 'light')}
      style={{
        transform: `scale(${appearanceSettings.uiScale})`,
        transformOrigin: 'top left',
        width: `${100 / appearanceSettings.uiScale}%`,
        height: `${100 / appearanceSettings.uiScale}%`
      }}
    >
      <Sidebar />
      <ErrorBoundary name="Tactical Interface">
        <DndContext
          sensors={isRenaming || isCommandRunning ? [] : sensors}
          collisionDetection={collisionDetection}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          modifiers={[]}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={safeHandleDragEnd}
          onDragCancel={handleDragCancel}
        >
           <PointerPositionProvider isDragging={activeItem !== null}>
             <div ref={containerRef} className="flex flex-1 overflow-hidden relative overscroll-none">
              <LivePanel
                dividerPosition={dividerPosition}
                islands={islands}
                handleTabClick={handleTabClick}
                moveToVault={moveToVault}
                saveToVault={saveToVault}
                closeTab={handleDeleteTab}
                onDeleteIsland={handleDeleteIsland}
                onRenameGroup={renameGroup}
                onToggleCollapse={toggleLiveGroupCollapse}
                isDraggingGroup={isDraggingGroup}
                isDraggingVaultItem={isDraggingVaultItem}
                groupSearchResults={groupSearchResults}
                groupUngroupedTabs={groupUngroupedTabs}
                deleteDuplicateTabs={deleteDuplicateTabs}
                sortGroupsToTop={sortGroupsToTop}
                showVault={showVault}
                isCreatingIsland={isCreatingIsland}
                creatingTabId={creatingTabId}
                vaultItems={vault}
                showDebugOverlays={appearanceSettings.showDebugOverlays}
              />
              {showVault && (
                <>
                  <div
                    id="panel-divider"
                    onMouseDown={showAppearancePanel ? undefined : handleMouseDown}
                    className={cn(
                      "w-1 bg-gx-gray/30 hover:bg-gx-accent cursor-ew-resize transition-[background-color,opacity] flex items-center justify-center z-50 flex-shrink-0 relative",
                      showAppearancePanel && "pointer-events-none opacity-0",
                      isResizing && "bg-gx-accent"
                    )}
                  >
                    <div className="absolute inset-y-0 -left-1 -right-1 cursor-ew-resize" />
                    <GripVertical className={cn("w-4 h-4 text-gx-gray transition-colors", isResizing && "text-gx-text")} />
                  </div>
                  <VaultPanel
                    dividerPosition={dividerPosition}
                    vault={vault}
                    removeFromVault={removeFromVault}
                    isDraggingLiveItem={!isDraggingVaultItem && activeItem !== null}
                    isDraggingGroup={isDraggingGroup}
                    createVaultGroup={createVaultGroup}
                    onRenameGroup={renameGroup}
                    onToggleCollapse={toggleVaultGroupCollapse}
                    sortVaultGroupsToTop={sortVaultGroupsToTop}
                    deleteVaultDuplicates={deleteVaultDuplicates}
                    deleteEmptyVaultGroups={deleteEmptyVaultGroups}
                    restoreFromVault={restoreFromVault}
                    vaultQuota={vaultQuota}
                    effectiveSyncEnabled={effectiveSyncEnabled}
                    syncRecovered={syncRecovered}
                    onClearSyncRecovered={clearSyncRecovered}
                    vaultTabCount={vaultTabCount}
                    compressionTier={compressionTier}
                    showCompressionWarning={showCompressionWarning}
                    onDismissCompressionWarning={dismissCompressionWarning}
                    showSyncDisabledWarning={showSyncDisabledWarning}
                    onDismissSyncDisabledWarning={dismissSyncDisabledWarning}
                    showDebugOverlays={appearanceSettings.showDebugOverlays}
                  />
                </>
              )}
            </div>
            <DragOverlay dropAnimation={{ duration: appearanceSettings.dropAnimationDuration ?? DROP_ANIMATION_DURATION_DEFAULT_MS, sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: String(appearanceSettings.dragOpacity) } } }) }}>
              {activeItem ? <DragOverlayContent activeItem={activeItem} /> : null}
            </DragOverlay>
          </PointerPositionProvider>
        </DndContext>
      </ErrorBoundary>

      {isLoading && (
        <div className="absolute top-0 left-0 right-0 h-1 bg-gx-gray z-[1000] overflow-hidden">
          <div className="h-full w-1/3 bg-gx-accent animate-loading-slide" />
        </div>
      )}
      {showTransferDialog && (
        <TransferDialog
          initialTab={transferDialogTab}
          onClose={closeTransferDialog}
        />
      )}
      <QuotaExceededModal
        isOpen={!!quotaExceededPending}
        bytesUsed={quotaExceededPending?.bytesUsed ?? 0}
        bytesAvailable={quotaExceededPending?.bytesAvailable ?? 0}
        onAction={handleQuotaExceededAction}
      />
      <HistoryToast />
    </div>
  );
};
