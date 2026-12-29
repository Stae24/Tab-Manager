import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  DragCancelEvent,
  MeasuringStrategy,
  defaultDropAnimationSideEffects,
  CollisionDetection
} from '@dnd-kit/core';

import {
  sortableKeyboardCoordinates
} from '@dnd-kit/sortable';
import { createCollisionDetection } from './dnd/collisionDetection';
import { DragModeProvider } from './dnd/DragModeContext';
import {
  ActiveDragInfo,
  buildDragPreview,
  DragPanel,
  DragPoint,
  DragPreview,
  DragTarget,
  applyDragTargetToLive,
  applyDragTargetToVault,
  computeLiveFlatIndex,
  computeLiveIslandFlatIndex,
  findPanelAtPoint,
  readDragGeometry,
  resolveDragTarget,
  resolveKeyboardDragTarget,
  targetsEqual
} from './dnd/dragTarget';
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
import type { GroupDescriptor } from '../store/commands/types';
import {
  DND_ACTIVATION_DISTANCE,
  DIVIDER_POSITION_MIN,
  DIVIDER_POSITION_MAX,
  DROP_ANIMATION_DURATION_DEFAULT_MS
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

function islandsStructureMatches(current: LiveItem[], expected: LiveItem[]): boolean {
  if (current.length !== expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    const actual = current[i];
    const wanted = expected[i];
    if (!actual || !wanted) return false;
    if (String(actual.id) !== String(wanted.id)) return false;
    const actualTabs = 'tabs' in actual && Array.isArray(actual.tabs) ? actual.tabs : null;
    const wantedTabs = 'tabs' in wanted && Array.isArray(wanted.tabs) ? wanted.tabs : null;
    if (Boolean(actualTabs) !== Boolean(wantedTabs)) return false;
    if (actualTabs && wantedTabs) {
      if (actualTabs.length !== wantedTabs.length) return false;
      for (let j = 0; j < wantedTabs.length; j += 1) {
        if (String(actualTabs[j]?.id) !== String(wantedTabs[j]?.id)) return false;
      }
    }
  }
  return true;
}

/** Wait until the store reflects the dropped order so the preview can be removed
 * without flashing the old order first. */
function readLiveGroupDescriptor(islands: LiveItem[], groupId: number): GroupDescriptor | undefined {
  if (groupId === -1) return undefined;
  const island = islands.find((item) => 'tabs' in item && parseNumericId(item.id) === groupId);
  if (!island || !('tabs' in island)) return undefined;
  return {
    title: island.title || '',
    color: island.color || 'grey',
    collapsed: island.collapsed === true,
  };
}

function waitForIslandsStructure(expected: LiveItem[], timeoutMs = 800): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (poll) clearInterval(poll);
      unsubscribe?.();
      resolve();
    };
    const check = () => {
      if (islandsStructureMatches(useStore.getState().islands, expected)) finish();
    };
    check();
    if (settled) return;
    poll = setInterval(check, 30);
    timer = setTimeout(finish, timeoutMs);
    unsubscribe = messageService.onMessage((message) => {
      if (message.type === 'REFRESH_TABS') check();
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
  const moveFromVault = useStore(state => state.moveFromVault);
  const dividerPosition = useStore(state => state.dividerPosition);
  const setDividerPosition = useStore(state => state.setDividerPosition);
  const removeFromVault = useStore(state => state.removeFromVault);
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
    return createCollisionDetection(BOTTOM_ZONES);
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
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);

   const inFlightCount = useRef(0);
   const preDragSnapshot = useRef<{ islands: LiveItem[]; vault: VaultItem[] } | null>(null);
   const activeDragRef = useRef<(ActiveDragInfo & { isPointer: boolean }) | null>(null);
   const pointerRef = useRef<DragPoint | null>(null);
   const dragTargetRef = useRef<DragTarget | null>(null);
   const committedPreviewRef = useRef<DragPreview | null>(null);
       const resolvedPointerRef = useRef<DragPoint | null>(null);
    const dragSessionRef = useRef(0);
   const pendingUpdateModeRef = useRef<'pointer' | 'scroll'>('pointer');
   const targetRafRef = useRef<number | null>(null);
   const isUnmounted = useRef(false);
   const containerRef = useRef<HTMLDivElement>(null);

  const displayedIslands = dragPreview?.islands ?? islands;
  const displayedVault = dragPreview?.vault ?? vault;

  useLayoutEffect(() => {
    committedPreviewRef.current = dragPreview;
  }, [dragPreview]);

  const vaultTabCount = useMemo(() => {
    return (displayedVault || []).reduce((acc, i) => {
      if (!i) return acc;
      if ('tabs' in i && i.tabs) return acc + i.tabs.length;
      return acc + 1;
    }, 0);
  }, [displayedVault]);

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
      if (targetRafRef.current !== null) {
        cancelAnimationFrame(targetRafRef.current);
        targetRafRef.current = null;
      }
      if (inFlightCount.current === 0) {
        clearPendingOperations();
      }
    };
  }, [clearPendingOperations]);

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

  const clearDragTargeting = useCallback(() => {
    if (targetRafRef.current !== null) {
      cancelAnimationFrame(targetRafRef.current);
      targetRafRef.current = null;
    }
    pointerRef.current = null;
    dragTargetRef.current = null;
    activeDragRef.current = null;
    resolvedPointerRef.current = null;
    setDragPreview(null);
  }, []);

  const updateDragTarget = useCallback((mode: 'pointer' | 'scroll' | 'drop' = 'pointer') => {
    const active = activeDragRef.current;
    const snapshot = preDragSnapshot.current;
    const pointer = pointerRef.current;
    const clearTarget = () => {
      dragTargetRef.current = null;
      resolvedPointerRef.current = pointer ? { ...pointer } : null;
      setDragPreview(null);
    };
    if (!active || !snapshot || !active.isPointer || !pointer) {
      clearTarget();
      return;
    }

    const resolved = resolvedPointerRef.current;
    const pointerSame = Boolean(
      resolved &&
      Math.abs(resolved.x - pointer.x) < 0.01 &&
      Math.abs(resolved.y - pointer.y) < 0.01
    );
    // A drop uses the preview the user sees: do not re-resolve unless the pointer
    // moved since the last update. Scroll and resize still recompute.
    if (pointerSame && mode !== 'scroll') return;

    const panel = findPanelAtPoint(pointer);
    if (!panel) {
      clearTarget();
      return;
    }

    // Measure the list as it is currently drawn (the committed preview), so the
    // pointer is compared with the rows the user sees.
    const committed = committedPreviewRef.current;
    const previewItems = panel === 'live' ? committed?.islands : committed?.vault;
    const panelItems = previewItems ?? (panel === 'live' ? snapshot.islands : snapshot.vault);
    const rootIds = panelItems.map((item) => String(item.id));
    const geometry = readDragGeometry(panel, rootIds);
    if (!geometry) {
      clearTarget();
      return;
    }

    const sourceItems = active.sourcePanel === 'live' ? snapshot.islands : snapshot.vault;
    const originalRootIds = sourceItems.map((item) => String(item.id));
    const nextTarget = resolveDragTarget(geometry, pointer, active, originalRootIds);
    resolvedPointerRef.current = { ...pointer };
    if (targetsEqual(dragTargetRef.current, nextTarget)) return;

    dragTargetRef.current = nextTarget;
    setDragPreview(buildDragPreview(snapshot.islands, snapshot.vault, active, nextTarget));
  }, []);

  const scheduleDragTargetUpdate = useCallback((mode: 'pointer' | 'scroll' = 'pointer') => {
    if (mode === 'scroll') pendingUpdateModeRef.current = 'scroll';
    if (targetRafRef.current !== null) return;
    targetRafRef.current = requestAnimationFrame(() => {
      targetRafRef.current = null;
      const nextMode = pendingUpdateModeRef.current;
      pendingUpdateModeRef.current = 'pointer';
      updateDragTarget(nextMode);
    });
  }, [updateDragTarget]);

  useEffect(() => {
    if (!activeItem || !activeDragRef.current?.isPointer) return;

    const handlePointerMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
      scheduleDragTargetUpdate('pointer');
    };
    const handleScrollOrResize = () => scheduleDragTargetUpdate('scroll');

    window.addEventListener('pointermove', handlePointerMove, true);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    scheduleDragTargetUpdate('pointer');

    return () => {
      window.removeEventListener('pointermove', handlePointerMove, true);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      if (targetRafRef.current !== null) {
        cancelAnimationFrame(targetRafRef.current);
        targetRafRef.current = null;
      }
    };
  }, [activeItem, scheduleDragTargetUpdate]);

  const handleDragStart = (event: DragStartEvent) => {
    dragSessionRef.current += 1;
    const data = event.active.data.current as DragData | undefined;
    const { islands, vault } = useStore.getState();
    preDragSnapshot.current = { islands, vault };

    const activator = (event as { activatorEvent?: Event }).activatorEvent;
    const isKeyboardActivator = Boolean(
      (typeof KeyboardEvent !== 'undefined' && activator instanceof KeyboardEvent) ||
      (activator && typeof activator.type === 'string' && activator.type.startsWith('key'))
    );
    const isPointer = !isKeyboardActivator;

    const foundInLive = findItemInList(islands, event.active.id);
    const found = foundInLive ?? findItemInList(vault, event.active.id);
    const isVault = Boolean(isVaultId(event.active.id)) ||
      (data?.type === 'island' && isVaultId(data.island.id)) ||
      (data?.type === 'tab' && isVaultId(data.tab.id)) ||
      (!foundInLive && Boolean(found));
    const sourcePanel: DragPanel = isVault ? 'vault' : 'live';
    const isIslandItem = Boolean((found && 'tabs' in found.item) || data?.type === 'island');
    const rootId = found && found.containerId !== 'root'
      ? String(found.containerId)
      : String(event.active.id);

    activeDragRef.current = {
      kind: isIslandItem ? 'island' : 'tab',
      id: String(event.active.id),
      sourcePanel,
      rootId,
      isPointer,
    };
    dragTargetRef.current = null;
    resolvedPointerRef.current = null;
    setDragPreview(null);

    const activatorX = activator && 'clientX' in activator && typeof (activator as PointerEvent).clientX === 'number'
      ? (activator as PointerEvent).clientX
      : null;
    const activatorY = activator && 'clientY' in activator && typeof (activator as PointerEvent).clientY === 'number'
      ? (activator as PointerEvent).clientY
      : null;
    pointerRef.current = isPointer && activatorX !== null && activatorY !== null
      ? { x: activatorX, y: activatorY }
      : null;

    if (data) setActiveItem(data);

    if (found) {
      const numericId = parseNumericId(event.active.id);
      if (numericId !== null) {
        addPendingOperation(numericId);
      }
    }

    setIsDraggingGroup(isIslandItem);
    setIsDraggingVaultItem(isVault);
  };

  const handleDragCancel = (event: DragCancelEvent) => {
    const numericActiveId = parseNumericId(event.active.id);

    if (preDragSnapshot.current) {
      const { islands, vault } = preDragSnapshot.current;
      useStore.setState({ islands, vault });
      preDragSnapshot.current = null;
    }

    if (numericActiveId !== null) {
      removePendingOperation(numericActiveId);
    }

    clearDragTargeting();
    setActiveItem(null);
    setIsDraggingVaultItem(false);
    setIsDraggingGroup(false);
  };

    const handleDragEnd = async (event: DragEndEvent) => {
    const { active } = event;
    const activeId = active.id;
    const numericActiveId = parseNumericId(activeId);
    const dragData = active.data?.current as DragData | undefined;
    const snapshot = preDragSnapshot.current;
    const dragInfo = activeDragRef.current;
    const session = dragSessionRef.current;

    inFlightCount.current += 1;

    let pendingCleaned = false;
    const cleanupPendingOperation = () => {
      if (pendingCleaned) return;
      pendingCleaned = true;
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

    try {
      if (!snapshot || !dragInfo) {
        return;
      }

      let target: DragTarget | null = null;
      if (dragInfo.isPointer) {
        // Keep the previewed target unless the pointer moved since the last update;
        // resolve synchronously when it did so a fast drop is never stale.
        updateDragTarget('drop');
        target = dragTargetRef.current;
      } else if (event.over) {
        target = resolveKeyboardDragTarget(snapshot.islands, snapshot.vault, dragInfo, event.over.id);
      }

      if (!target) {
        return;
      }

      if (target.zone === 'create-island') {
        if (!dragData || dragData.type !== 'tab' || dragInfo.sourcePanel !== 'live') {
          logger.warn('[Dashboard] Create-island dropzone only accepts live tab drags.');
          return;
        }

        const tabId = parseNumericId(dragData.tab.id);
        if (tabId === null) {
          logger.error('[Dashboard] Could not resolve Tab ID from tab payload:', dragData.tab.id);
          return;
        }

        let started = false;
        try {
          const tab = await tabService.getTab(tabId);
          if (tab.pinned) {
            logger.warn('Dashboard', 'Cannot create island from pinned tab');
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
        }
        return;
      }

      if (dragInfo.sourcePanel === 'live' && target.panel === 'vault') {
        if (dragInfo.kind === 'island' && target.containerId !== 'root') return;
        await moveToVault(activeId, { containerId: target.containerId, index: target.index });
        return;
      }

      if (dragInfo.sourcePanel === 'vault' && target.panel === 'live') {
        if (dragInfo.kind === 'island' && target.containerId !== 'root') return;
        cleanupPendingOperation();
        setIsLoading(true);
        try {
          await moveFromVault(activeId, { containerId: target.containerId, index: target.index });
        } finally {
          setIsLoading(false);
        }
        return;
      }

      if (dragInfo.sourcePanel === 'vault' && target.panel === 'vault') {
        const located = findItemInList(snapshot.vault, activeId);
        if (!located) return;
        if (String(target.containerId) === String(located.containerId) && target.index === located.index) {
          return;
        }
        const nextVault = applyDragTargetToVault(snapshot.vault, activeId, target);
        if (!nextVault) return;
        await useStore.getState().reorderVault(nextVault);
        return;
      }

      if (dragInfo.sourcePanel !== 'live' || target.panel !== 'live') {
        return;
      }

      if (dragInfo.kind === 'island') {
        if (target.containerId !== 'root') return;
        const located = findItemInList(snapshot.islands, activeId);
        if (!located || !('tabs' in located.item)) return;
        if (String(target.containerId) === String(located.containerId) && target.index === located.index) {
          return;
        }
        const activeIsland = located.item;
        const nextIslands = applyDragTargetToLive(snapshot.islands, activeId, target);
        if (!nextIslands) return;
        const numericGroupId = parseNumericId(activeId);
        const fromIndex = computeLiveIslandFlatIndex(snapshot.islands, activeId);
        const toIndex = computeLiveIslandFlatIndex(nextIslands, activeId);
        if (numericGroupId === null || fromIndex === null || toIndex === null) return;
        if (fromIndex === toIndex) return;
        const windowId = activeIsland.tabs[0]?.windowId ?? -1;

        addPendingOperation(numericGroupId);
        setIsLoading(true);
        try {
          const result = await executeCommand({
            type: 'move-island',
            payload: {
              islandId: numericGroupId,
              fromIndex,
              toIndex,
              fromWindowId: windowId,
              toWindowId: windowId,
            },
          });
          if (result.ok && !result.skipped) {
            cleanupPendingOperation();
            await waitForIslandsStructure(nextIslands);
          }
        } finally {
          setIsLoading(false);
        }
        return;
      }

      const located = findItemInList(snapshot.islands, activeId);
      if (!located || 'tabs' in located.item) return;
      if (String(target.containerId) === String(located.containerId) && target.index === located.index) {
        return;
      }

      const activeTab = located.item as TabType;
      const nextIslands = applyDragTargetToLive(snapshot.islands, activeId, target);
      if (!nextIslands) return;

      const tabId = parseNumericId(activeId);
      const fromIndex = computeLiveFlatIndex(snapshot.islands, activeId);
      const toIndex = computeLiveFlatIndex(nextIslands, activeId);
      if (tabId === null || fromIndex === null || toIndex === null) return;

      const fromGroupId = located.containerId === 'root'
        ? -1
        : (parseNumericId(located.containerId) ?? -1);
      const toGroupId = target.containerId === 'root'
        ? -1
        : (parseNumericId(target.containerId) ?? -1);
      const windowId = activeTab.windowId ?? -1;
      const fromGroup = readLiveGroupDescriptor(snapshot.islands, fromGroupId);
      const toGroup = readLiveGroupDescriptor(snapshot.islands, toGroupId);

      addPendingOperation(tabId);
      setIsLoading(true);
      try {
        const result = await executeCommand({
          type: 'move-tab',
          payload: {
            tabId,
            fromIndex,
            toIndex,
            fromGroupId,
            toGroupId,
            fromWindowId: windowId,
            toWindowId: windowId,
            fromGroup,
            toGroup,
            fingerprint: activeTab.url ? { url: activeTab.url, title: activeTab.title } : undefined,
          },
        });
        if (result.ok && !result.skipped) {
          cleanupPendingOperation();
          await waitForIslandsStructure(
            nextIslands.filter((item) => !('tabs' in item && Array.isArray(item.tabs) && item.tabs.length === 0))
          );
        }
      } finally {
        setIsLoading(false);
      }
    } catch (error) {
      logger.error('Dashboard', 'Drag end handling failed:', error);
    } finally {
      cleanupPendingOperation();
      if (dragSessionRef.current === session) {
        preDragSnapshot.current = null;
        clearDragTargeting();
      }
    }
  };

  const safeHandleDragEnd = async (event: DragEndEvent) => {
    try {
      await handleDragEnd(event);
    } catch (error) {
      logger.error('Dashboard', 'Drag end failed:', error);
    }
  };

  const isPointerDragging = activeItem !== null && activeDragRef.current?.isPointer === true;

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
          onDragEnd={safeHandleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <DragModeProvider isPointerDragging={isPointerDragging}>
             <div ref={containerRef} className="flex flex-1 overflow-hidden relative overscroll-none">
              <LivePanel
                dividerPosition={dividerPosition}
                islands={displayedIslands}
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
                vaultItems={displayedVault}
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
                    vault={displayedVault}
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
            {createPortal(
              <DragOverlay className="dnd-drag-overlay" dropAnimation={{ duration: appearanceSettings.dropAnimationDuration ?? DROP_ANIMATION_DURATION_DEFAULT_MS, sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: String(appearanceSettings.dragOpacity) } } }) }}>
                {activeItem ? (
                  <div
                    className={cn(isDarkMode ? 'dark' : 'light')}
                    style={{
                      width: `${100 / appearanceSettings.uiScale}%`,
                      height: `${100 / appearanceSettings.uiScale}%`,
                      transform: `scale(${appearanceSettings.uiScale})`,
                      transformOrigin: 'top left'
                    }}
                  >
                    <DragOverlayContent activeItem={activeItem} />
                  </div>
                ) : null}
              </DragOverlay>,
              document.body
            )}
          </DragModeProvider>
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
