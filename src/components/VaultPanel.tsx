import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Plus, Save, LayoutGrid, X, CopyX, FolderX } from 'lucide-react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Island } from './Island';
import { TabCard } from './TabCard';
import { DroppableGap } from './DroppableGap';
import { QuotaWarningBanner } from './QuotaWarningBanner';
import { CompressionWarning } from './CompressionWarning';
import { ScrollContainerProvider } from '../contexts/ScrollContainerContext';
import { cn } from '../utils/cn';
import { logger } from '../utils/logger';
import { useStore } from '../store/useStore';
import { VaultItem, Island as IslandType, Tab as TabType, UniversalId, VaultQuotaInfo, DashboardRow, CompressionTier } from '../types';
import { TAB_GAP_DEFAULT, VIRTUAL_ROW_ESTIMATE_SIZE, VIRTUAL_ROW_OVERSCAN, PANEL_LIST_PADDING_X_DEFAULT, PANEL_HEADER_PADDING_TOP_DEFAULT, PANEL_HEADER_PADDING_BOTTOM_DEFAULT, PANEL_HEADER_PADDING_LEFT_DEFAULT, PANEL_HEADER_PADDING_RIGHT_DEFAULT, PANEL_HEADER_ICON_TITLE_GAP_DEFAULT, PANEL_HEADER_TITLE_ACTION_GAP_DEFAULT, PANEL_HEADER_ACTION_GAP_DEFAULT, PANEL_LIST_GAP_DEFAULT, PANEL_LIST_PADDING_TOP_DEFAULT, PANEL_LIST_PADDING_BOTTOM_DEFAULT, EMPTY_STATE_PADDING_DEFAULT } from '../constants';

interface VaultPanelProps {
  dividerPosition: number;
  vault: VaultItem[];
  removeFromVault: (id: UniversalId) => void;
  isDraggingLiveItem: boolean;
  isDraggingGroup?: boolean;
  createVaultGroup: () => void;
  onRenameGroup: (id: UniversalId, title: string) => void;
  onToggleCollapse: (id: UniversalId) => void;
  sortVaultGroupsToTop: () => Promise<void>;
  deleteVaultDuplicates: () => Promise<void>;
  deleteEmptyVaultGroups: () => Promise<void>;
  restoreFromVault: (id: UniversalId) => void;
  vaultQuota: VaultQuotaInfo | null;
  effectiveSyncEnabled: boolean;
  syncRecovered?: boolean;
  onClearSyncRecovered?: () => void;
  vaultTabCount?: number;
  onManageStorage?: () => void;
  compressionTier?: CompressionTier;
  showCompressionWarning?: boolean;
  onDismissCompressionWarning?: () => void;
  showSyncDisabledWarning?: boolean;
  onDismissSyncDisabledWarning?: () => void;
  showDebugOverlays?: boolean;
}

export const VaultPanel: React.FC<VaultPanelProps> = ({
  dividerPosition,
  vault,
  removeFromVault,
  isDraggingLiveItem,
  isDraggingGroup,
  createVaultGroup,
  onRenameGroup,
  onToggleCollapse,
  sortVaultGroupsToTop,
  deleteVaultDuplicates,
  deleteEmptyVaultGroups,
  restoreFromVault,
  vaultQuota,
  effectiveSyncEnabled,
  syncRecovered,
  onClearSyncRecovered,
  vaultTabCount,
  onManageStorage,
  compressionTier = 'full',
  showCompressionWarning = false,
  onDismissCompressionWarning,
  showSyncDisabledWarning = false,
  onDismissSyncDisabledWarning,
  showDebugOverlays
}) => {
  const { setNodeRef, isOver } = useDroppable({
    id: 'vault-dropzone',
  });

  const { setNodeRef: setBottomRef, isOver: isBottomOver } = useDroppable({
    id: 'vault-bottom',
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [showRecoveryBanner, setShowRecoveryBanner] = useState(true);
  const [cleaningAction, setCleaningAction] = useState<'duplicates' | 'emptyGroups' | null>(null);
  const [isShortContent, setIsShortContent] = useState(false);
  const [bottomNode, setBottomNode] = useState<HTMLElement | null>(null);
  const [dropzoneRect, setDropzoneRect] = useState<DOMRect | null>(null);

  const animationIntensity = useStore((s) => s.appearanceSettings.animationIntensity);
  const panelListPaddingX = useStore((s) => s.appearanceSettings.panelListPaddingX);
  const showPanelName = useStore((s) => s.appearanceSettings.showPanelName);
  const showPanelIcon = useStore((s) => s.appearanceSettings.showPanelIcon);
  const panelHeaderPaddingTop = useStore((s) => s.appearanceSettings.panelHeaderPaddingTop);
  const panelHeaderPaddingBottom = useStore((s) => s.appearanceSettings.panelHeaderPaddingBottom);
  const panelHeaderPaddingLeft = useStore((s) => s.appearanceSettings.panelHeaderPaddingLeft);
  const panelHeaderPaddingRight = useStore((s) => s.appearanceSettings.panelHeaderPaddingRight);
  const panelHeaderIconTitleGap = useStore((s) => s.appearanceSettings.panelHeaderIconTitleGap);
  const panelHeaderTitleActionGap = useStore((s) => s.appearanceSettings.panelHeaderTitleActionGap);
  const panelHeaderActionGap = useStore((s) => s.appearanceSettings.panelHeaderActionGap);
  const panelListGap = useStore((s) => s.appearanceSettings.panelListGap);
  const panelListPaddingTop = useStore((s) => s.appearanceSettings.panelListPaddingTop);
  const panelListPaddingBottom = useStore((s) => s.appearanceSettings.panelListPaddingBottom);
  const emptyStatePadding = useStore((s) => s.appearanceSettings.emptyStatePadding) ?? EMPTY_STATE_PADDING_DEFAULT;
  const tabGap = useStore((s) => s.appearanceSettings.tabGap) ?? TAB_GAP_DEFAULT;

  const contentWrapperRef = useRef<HTMLDivElement>(null);
  const vaultListRef = useRef<HTMLDivElement>(null);

  const handleDeleteDuplicates = async () => {
    setCleaningAction('duplicates');
    try {
      await deleteVaultDuplicates();
    } catch (error) {
      logger.error('VaultPanel', 'Failed to delete vault duplicates:', error);
    } finally {
      const cleanupDelay = animationIntensity === 'off' ? 0 : animationIntensity === 'subtle' ? 200 : 500;
      setTimeout(() => setCleaningAction(null), cleanupDelay);
    }
  };

  const handleDeleteEmptyGroups = async () => {
    setCleaningAction('emptyGroups');
    try {
      await deleteEmptyVaultGroups();
    } catch (error) {
      logger.error('VaultPanel', 'Failed to delete empty vault groups:', error);
    } finally {
      const cleanupDelay = animationIntensity === 'off' ? 0 : animationIntensity === 'subtle' ? 200 : 500;
      setTimeout(() => setCleaningAction(null), cleanupDelay);
    }
  };

  const rowItems = useMemo(() => {
    const rows: DashboardRow[] = [];
    (vault || []).forEach((item: VaultItem, index: number) => {
      const isCurrentIsland = 'tabs' in item;
      const prevItem = vault?.[index - 1];
      const isPrevIsland = prevItem && 'tabs' in prevItem;
      const showGap = isCurrentIsland && isPrevIsland;

      if (showGap) {
        rows.push({ type: 'gap', id: `vault-gap-${index}`, index });
      }
      rows.push({ type: 'item', id: item.id, item });
    });
    return rows;
  }, [vault]);

  const measuredHeightsRef = useRef<Map<number, number>>(new Map());

  const virtualizer = useVirtualizer({
    count: rowItems.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => measuredHeightsRef.current.get(index) ?? VIRTUAL_ROW_ESTIMATE_SIZE,
    getItemKey: (index) => rowItems[index].id,
    overscan: VIRTUAL_ROW_OVERSCAN,
  });

  useLayoutEffect(() => {
    const list = vaultListRef.current;
    if (!list) return;

    // Measure rows before paint so optimistic group membership changes update offsets
    // and total height atomically instead of lagging behind via ResizeObserver.
    for (const child of Array.from(list.children)) {
      if (child instanceof HTMLElement && child.hasAttribute('data-index')) {
        virtualizer.measureElement?.(child);
      }
    }
  }, [rowItems, tabGap, virtualizer]);

  useEffect(() => {
    const checkContentHeight = () => {
      const wrapper = contentWrapperRef.current;
      if (!wrapper) return;

      const parent = wrapper.parentElement;
      if (!parent) return;

      const containerHeight = parent.clientHeight;
      const contentHeight = virtualizer.getTotalSize();
      const dropzoneHeight = 120;

      setIsShortContent(contentHeight + dropzoneHeight < containerHeight);
    };

    checkContentHeight();

    const resizeObserver = new ResizeObserver(checkContentHeight);
    const wrapper = contentWrapperRef.current;
    if (wrapper?.parentElement) {
      resizeObserver.observe(wrapper.parentElement);
    }

    return () => resizeObserver.disconnect();
  }, [virtualizer, rowItems.length]);

  useEffect(() => {
    if (!bottomNode) return;

    const updateRect = () => setDropzoneRect(bottomNode.getBoundingClientRect());
    updateRect();

    const observer = new ResizeObserver(updateRect);
    observer.observe(bottomNode);
    window.addEventListener('scroll', updateRect, true);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [bottomNode]);

  const setBottomRefWithTracking = useCallback((node: HTMLElement | null) => {
    setBottomNode(node);
    setBottomRef(node);
  }, [setBottomRef]);

  const renderVaultList = () => {
    return (
      <SortableContext items={(vault || []).map(i => i.id)} strategy={verticalListSortingStrategy}>
        <div
          ref={vaultListRef}
          className="relative shrink-0"
          style={{ height: `${virtualizer.getTotalSize()}px`, width: '100%' }}
        >
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const row = rowItems[virtualRow.index];

            return (
              <div
                key={virtualRow.key}
                data-index={virtualRow.index}
                ref={virtualizer.measureElement}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualRow.start}px)`,
                  ...(row.type !== 'gap' && { paddingBottom: `${tabGap}px` }),
                }}
              >
                {row.type === 'gap' ? (
                  <DroppableGap index={row.index} panelType="vault" isDraggingGroup={isDraggingGroup} />
                ) : (
                  'tabs' in row.item ? (
                    <Island
                      island={row.item as unknown as IslandType}
                      isVault={true}
                      onRestore={() => restoreFromVault(row.item.id)}
                      onDelete={() => removeFromVault(row.item.id)}
                      onRename={(title) => onRenameGroup(row.item.id, title)}
                      onToggleCollapse={() => onToggleCollapse(row.item.id)}
                      onTabRestore={(tab) => restoreFromVault(tab.id)}
                      onTabClose={(id) => removeFromVault(id)}
                    />
                  ) : (
                    <TabCard
                      tab={row.item as unknown as TabType}
                      isVault={true}
                      onRestore={() => restoreFromVault(row.item.id)}
                      onClose={() => removeFromVault(row.item.id)}
                    />
                  )
                )}
              </div>
            );
          })}
        </div>
      </SortableContext>
    );
  };

  const renderEmptyState = () => {
    if ((vault || []).length !== 0) return null;
    return (
      <div className="flex flex-col items-center justify-center h-full text-gx-subtle opacity-20 group" style={{ padding: emptyStatePadding }}>
        <Save size={64} className="group-hover:scale-110 transition-transform duration-500" />
        <p className="text-[10px] font-black mt-6 italic uppercase tracking-[0.3em] text-center leading-loose">
          Initiate data transfer<br />to secure items
        </p>
      </div>
    );
  };

  return (
    <div
      ref={setNodeRef}
      id="vault-dropzone"
      className={cn(
        "flex flex-col h-full overflow-hidden bg-gx-gray/60 relative transition-[background-color,ring-color] duration-300",
        isOver && isDraggingLiveItem && "bg-gx-red/5 ring-4 ring-inset ring-gx-red/10"
      )}
      style={{ width: `calc(${100 - dividerPosition}% - 0.125rem)` }}
    >
      <style>{`
        .vault-header-row {
          container-type: inline-size;
          container-name: vault-header;
        }
        @container vault-header (max-width: 220px) {
          .vault-panel-title {
            display: none !important;
          }
          .vault-panel-actions {
            margin-left: 0 !important;
          }
        }
      `}</style>
      <div ref={headerRef}
        className="vault-header-row flex items-center justify-between border-b border-gx-gray flex-shrink-0 bg-gx-gray/80 backdrop-blur-md z-20"
        style={{
          paddingTop: panelHeaderPaddingTop ?? PANEL_HEADER_PADDING_TOP_DEFAULT,
          paddingBottom: panelHeaderPaddingBottom ?? PANEL_HEADER_PADDING_BOTTOM_DEFAULT,
          paddingRight: panelHeaderPaddingRight ?? PANEL_HEADER_PADDING_RIGHT_DEFAULT,
          paddingLeft: (showPanelIcon || showPanelName) ? (panelHeaderPaddingLeft ?? PANEL_HEADER_PADDING_LEFT_DEFAULT) : 0
        }}
      >
        {(showPanelIcon || showPanelName) && (
          <div className="vault-panel-title flex items-center min-w-0 overflow-hidden" style={{ gap: panelHeaderIconTitleGap ?? PANEL_HEADER_ICON_TITLE_GAP_DEFAULT }}>
            {showPanelIcon && (
              <Save className="w-4 h-4 text-gx-red drop-shadow-[0_0_4px_rgba(239,68,68,0.6)] flex-shrink-0" />
            )}
            {showPanelName && (
              <h2 className="text-sm font-bold tracking-widest uppercase italic text-gx-red truncate flex-1 min-w-0">Vault</h2>
            )}
          </div>
        )}
        <div
          className="vault-panel-actions flex items-center"
          style={{ gap: panelHeaderActionGap ?? PANEL_HEADER_ACTION_GAP_DEFAULT, marginLeft: (showPanelIcon || showPanelName) ? (panelHeaderTitleActionGap ?? PANEL_HEADER_TITLE_ACTION_GAP_DEFAULT) : 0 }}
        >
          <button
            onClick={sortVaultGroupsToTop}
            title="Sort Groups to Top"
            className="p-1 hover:bg-gx-red/20 hover:text-gx-red rounded transition-all group"
          >
            <LayoutGrid size={14} className="group-hover:scale-110 transition-transform" />
          </button>
          <button
            onClick={handleDeleteDuplicates}
            title="Delete Duplicates"
            className={cn(
              "p-1 rounded transition-all group",
              cleaningAction === 'duplicates' && "animate-pulse text-gx-red",
              cleaningAction !== 'duplicates' && "hover:bg-gx-red/20 hover:text-gx-red"
            )}
          >
            <CopyX size={14} className={cn(
              "transition-transform",
              cleaningAction !== 'duplicates' && "group-hover:scale-110"
            )} />
          </button>
          <button
            onClick={handleDeleteEmptyGroups}
            title="Delete Empty Groups"
            className={cn(
              "p-1 rounded transition-all group",
              cleaningAction === 'emptyGroups' && "animate-pulse text-gx-red",
              cleaningAction !== 'emptyGroups' && "hover:bg-gx-red/20 hover:text-gx-red"
            )}
          >
            <FolderX size={14} className={cn(
              "transition-transform",
              cleaningAction !== 'emptyGroups' && "group-hover:scale-110"
            )} />
          </button>
          <button onClick={createVaultGroup} title="Add Group" className="p-1 hover:bg-gx-red/20 hover:text-gx-red rounded transition-all">
            <Plus className="w-4 h-4" />
          </button>
          <span className="text-[10px] text-gx-muted font-black tracking-tighter bg-gx-gray/50 px-2 py-0.5 rounded border border-gx-border">{vaultTabCount ?? 0} TABS</span>
        </div>
      </div>

      {showSyncDisabledWarning && (
        <div className="bg-gx-red/20 border-b border-gx-red/30 px-4 py-2 flex items-center justify-between flex-shrink-0">
          <span className="text-xs text-gx-red">
            ⚠️ Vault too large for sync. Using local storage. Clear vault and re-enable sync in settings to retry.
          </span>
          <button
            onClick={onDismissSyncDisabledWarning}
            className="text-gx-red hover:text-gx-text transition-colors p-1"
            title="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {syncRecovered && showRecoveryBanner && (
        <div className="bg-green-500/20 border-b border-green-500/30 px-4 py-2 flex items-center justify-between flex-shrink-0">
          <span className="text-xs text-green-400">
            ✅ Sync data repaired from backup. Your vault is now syncing across devices.
          </span>
          <button
            onClick={() => {
              setShowRecoveryBanner(false);
              onClearSyncRecovered?.();
            }}
            className="text-green-400 hover:text-gx-text transition-colors p-1"
            title="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto overflow-x-hidden scroll-smooth overscroll-none"
        style={{ 
          paddingLeft: panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT,
          paddingRight: panelListPaddingX ?? PANEL_LIST_PADDING_X_DEFAULT,
          paddingTop: panelListPaddingTop ?? PANEL_LIST_PADDING_TOP_DEFAULT,
          paddingBottom: panelListPaddingBottom ?? PANEL_LIST_PADDING_BOTTOM_DEFAULT,
          display: 'flex',
          flexDirection: 'column',
          gap: panelListGap ?? PANEL_LIST_GAP_DEFAULT
        }}
      >
        <ScrollContainerProvider containerRef={scrollRef}>
          <div ref={contentWrapperRef} className="flex flex-col min-h-full">
            {vaultQuota && effectiveSyncEnabled && (
            <QuotaWarningBanner
              warningLevel={vaultQuota.warningLevel}
              percentage={vaultQuota.percentage}
              syncEnabled={true}
              onManageStorage={onManageStorage}
            />
          )}

          {showCompressionWarning && compressionTier !== 'full' && onDismissCompressionWarning && (
            <CompressionWarning
              tier={compressionTier}
              onDismiss={onDismissCompressionWarning}
            />
          )}

          {renderVaultList()}
          {renderEmptyState()}

          <div
            className={cn(
              "w-full flex items-center justify-center transition-colors min-h-24",
              showDebugOverlays && [
                "border-2 border-dashed",
                isBottomOver ? "border-yellow-500 bg-yellow-500/30" : "border-green-500/50 bg-green-500/10"
              ],
              isShortContent ? "flex-1 min-h-24" : "h-24"
            )}
          >
            <div
              ref={setBottomRefWithTracking}
              id="vault-bottom"
              className={cn(
                "w-full h-full transition-colors",
                showDebugOverlays && [
                  "border-2 border-dashed",
                  isBottomOver ? "border-yellow-400 bg-yellow-400/20" : "border-green-500/50 bg-green-500/10"
                ]
              )}
            />
          </div>

          {/* Debug overlay showing actual dnd-kit detection area */}
          {showDebugOverlays && dropzoneRect && (
            <div
              className={cn(
                "fixed border-2 pointer-events-none z-[9999] transition-colors",
                isBottomOver
                  ? "border-yellow-500 bg-yellow-500/30"
                  : "border-green-500 bg-green-500/20"
              )}
              style={{
                top: dropzoneRect.top,
                left: dropzoneRect.left,
                width: dropzoneRect.width,
                height: dropzoneRect.height,
              }}
            >
              <span className={cn(
                "absolute top-0 left-0 text-black text-[10px] px-1 font-bold transition-colors",
                isBottomOver ? "bg-yellow-500" : "bg-green-500"
              )}>
                {isBottomOver ? "HOVERED!" : "vault-bottom"}
              </span>
            </div>
          )}
          </div>
        </ScrollContainerProvider>
      </div>

    </div>
  );
};
