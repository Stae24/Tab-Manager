import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, ChevronRight, Trash2, Save, LogOut, ExternalLink, Edit3, X, Snowflake, Copy, Check } from 'lucide-react';
import { useSortable, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useDragMode } from './dnd/DragModeContext';
import { CSS } from '@dnd-kit/utilities';
import { TabCard } from './TabCard';
import { VaultConnectionBorder, VaultConnectionMarker, type VaultConnectionState } from './VaultConnectionIndicator';
import { useVaultGroupConnectionStatus } from '../hooks/useVaultConnection';
import { ContextMenu } from './ContextMenu';
import { ConfirmCloseDialog } from './ConfirmCloseDialog';
import { getShownLiveTabs, filterTabsForBulkAction, revalidateCandidateTabs, toNumericIds } from '../utils/bulkTabActions';
import { isSearchActive } from '../search';
import { cn, getIslandBorderColor, getBorderRadiusClass, getBottomBorderRadiusClass } from '../utils/cn';
import { Island as IslandType, Tab, UniversalId } from '../types/index';
import { tabService } from '../services/tabService';

const { ungroupTab, discardTabs, duplicateIsland, closeTabs } = tabService;
import { useStore, parseNumericId } from '../store/useStore';
import { VIRTUAL_ROW_ESTIMATE_SIZE, Z_INDEX_SCALE, GROUP_TAB_PADDING_X_DEFAULT, GROUP_TAB_PADDING_TOP_DEFAULT, GROUP_TAB_PADDING_BOTTOM_DEFAULT, GROUP_TAB_GAP_DEFAULT, GROUP_HEADER_GAP_DEFAULT, GROUP_BORDER_WIDTH_DEFAULT } from '../constants';
import { getGroupHeaderPadding } from '../utils/spacingHelpers';
import { logger } from '../utils/logger';
import { isIsland } from '../store/utils';

interface IslandProps {
  island: IslandType;
  onTabClick?: (tab: Tab) => void;
  onToggleCollapse?: () => void;
  onDelete?: () => void;
  onSave?: () => void;
  onNonDestructiveSave?: () => void;
  onRestore?: () => void;
  onRename?: (title: string) => void;
  onTabSave?: (tab: Tab) => void;
  onTabRestore?: (tab: Tab) => void;
  onTabClose?: (id: UniversalId) => void;
  isOverlay?: boolean;
  disabled?: boolean;
  isVault?: boolean;
}

export const Island: React.FC<IslandProps> = React.memo(({
  island,
  onTabClick,
  onDelete,
  onSave,
  onNonDestructiveSave,
  onRestore,
  onRename,
  onToggleCollapse,
  onTabSave,
  onTabRestore,
  onTabClose,
  isOverlay,
  disabled,
  isVault,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const appearanceSettings = useStore(state => state.appearanceSettings);
  const setIsRenaming = useStore(state => state.setIsRenaming);
  const toggleLiveGroupCollapse = useStore(state => state.toggleLiveGroupCollapse);
  const supportsGroupCollapse = useStore(state => state.supportsGroupCollapse);
  const isGroupConnectionVisible = Boolean(island.collapsed && !isOverlay);
  const isGroupConnected = useVaultGroupConnectionStatus(island.tabs || [], Boolean(isVault), isGroupConnectionVisible);
  const groupConnection: VaultConnectionState | null = isGroupConnected
    ? (isVault ? 'open-live' : 'in-vault')
    : null;
  const [editTitle, setEditTitle] = useState(island.title);
  const [showMenu, setShowMenu] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const [pendingCloseTabs, setPendingCloseTabs] = useState<Tab[] | null>(null);
  const storeIslands = useStore(state => state.islands);
  const parsedQuery = useStore(state => state.parsedQuery);
  const searchResults = useStore(state => state.searchResults);

  const borderColor = getIslandBorderColor(island.color);
  const groupTabPaddingX = appearanceSettings.groupTabPaddingX ?? GROUP_TAB_PADDING_X_DEFAULT;
  const groupTabPaddingTop = appearanceSettings.groupTabPaddingTop ?? GROUP_TAB_PADDING_TOP_DEFAULT;
  const groupTabPaddingBottom = appearanceSettings.groupTabPaddingBottom ?? GROUP_TAB_PADDING_BOTTOM_DEFAULT;
  const groupTabGap = appearanceSettings.groupTabGap ?? GROUP_TAB_GAP_DEFAULT;
  const groupHeaderGap = appearanceSettings.groupHeaderGap ?? GROUP_HEADER_GAP_DEFAULT;
  const groupBorderWidth = appearanceSettings.groupBorderWidth ?? GROUP_BORDER_WIDTH_DEFAULT;
  const groupHeaderPaddingDefaults = getGroupHeaderPadding(appearanceSettings.compactGroupHeaders);
  const groupHeaderPaddingTop = appearanceSettings.groupHeaderPaddingTop ?? groupHeaderPaddingDefaults.top;
  const groupHeaderPaddingBottom = appearanceSettings.groupHeaderPaddingBottom ?? groupHeaderPaddingDefaults.bottom;
  const groupHeaderPaddingLeft = appearanceSettings.groupHeaderPaddingLeft ?? groupHeaderPaddingDefaults.left;
  const groupHeaderPaddingRight = appearanceSettings.groupHeaderPaddingRight ?? groupHeaderPaddingDefaults.right;

  const buttonPadding: Record<string, string> = {
    small: 'p-0.5',
    medium: 'p-1',
    large: 'p-1.5',
  };

  const buttonIconSize: Record<string, number> = {
    small: 12,
    medium: 14,
    large: 16,
  };

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: island.id,
    data: { type: 'island', island },
    disabled: disabled || isEditing, // Disable DnD when editing
  });

  const { isPointerDragging } = useDragMode();
  const suppressSortableTransform = isPointerDragging && !isOverlay;
  const style = {
    transform: suppressSortableTransform ? undefined : CSS.Transform.toString(transform),
    transition: suppressSortableTransform ? undefined : transition,
    opacity: isDragging && !isOverlay ? appearanceSettings.dragOpacity : 1,
    zIndex: isOverlay ? Z_INDEX_SCALE.dragOverlay : undefined,
  };

  const handleRename = () => {
    if (editTitle !== island.title) {
      onRename?.(editTitle.trim());
    }
    setIsEditing(false);
    setIsRenaming(false);
  };

  const handleToggleCollapse = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOverlay) return;

    if (onToggleCollapse) {
      onToggleCollapse();
    } else {
      toggleLiveGroupCollapse(island.id);
    }
  };

  // Start renaming from context menu
  const handleRenameFromMenu = () => {
    setShowMenu(false);
    setEditTitle(island.title);
    setIsEditing(true);
    setIsRenaming(true);
  };

  // Ungroup all tabs
  const handleUngroupAll = () => {
    setShowMenu(false);
    const ids = (island.tabs || []).map(t => parseNumericId(t.id)).filter((id): id is number => id !== null);
    if (ids.length > 0) {
      const store = useStore.getState();
      if (typeof store.ungroupTabs === 'function') void store.ungroupTabs(ids);
      else ungroupTab(ids);
    }
  };

  const skipPinned = appearanceSettings.skipPinnedTabsOnBulkActions !== false;
  const skipActiveOnFreeze = appearanceSettings.skipActiveTabOnFreeze !== false;

  const shownLiveTabs = React.useMemo(() => {
    if (isVault) return [];
    const isSearchMode = Boolean(parsedQuery && isSearchActive(parsedQuery));
    return getShownLiveTabs(storeIslands, isSearchMode, searchResults);
  }, [isVault, storeIslands, parsedQuery, searchResults]);

  const groupTabIds = React.useMemo(
    () => new Set((island.tabs || []).map(t => String(t.id))),
    [island.tabs]
  );

  const closeOtherTabsList = React.useMemo(
    () => filterTabsForBulkAction(shownLiveTabs, {
      excludeGroupTabIds: groupTabIds,
      skipPinned,
      skipActive: false,
      skipDiscarded: false,
    }),
    [shownLiveTabs, groupTabIds, skipPinned]
  );

  const freezeOtherTabsList = React.useMemo(
    () => filterTabsForBulkAction(shownLiveTabs, {
      excludeGroupTabIds: groupTabIds,
      skipPinned,
      skipActive: skipActiveOnFreeze,
      skipDiscarded: true,
    }),
    [shownLiveTabs, groupTabIds, skipPinned, skipActiveOnFreeze]
  );

  // Freeze all tabs (only non-discarded ones)
  const handleFreezeAll = async () => {
    setShowMenu(false);
    const ids = (island.tabs || [])
      .filter(t => !t.discarded)
      .filter(t => !(skipPinned && t.pinned))
      .filter(t => !(skipActiveOnFreeze && t.active))
      .map(t => parseNumericId(t.id))
      .filter((id): id is number => id !== null);
    if (ids.length > 0) {
      try {
        const store = useStore.getState();
        if (typeof store.freezeTabs === 'function') {
          await store.freezeTabs(ids, 'Freeze group tabs');
        } else {
          await discardTabs(ids);
        }
      } catch (error) {
        logger.error('[Island] Failed to freeze tabs:', error);
      }
    }
  };

  const handleFreezeOtherTabs = async () => {
    setShowMenu(false);
    const ids = toNumericIds(freezeOtherTabsList);
    if (ids.length === 0) return;
    try {
      const store = useStore.getState();
      if (typeof store.freezeTabs === 'function') {
        await store.freezeTabs(ids, 'Freeze other tabs');
      } else {
        await discardTabs(ids);
      }
    } catch (error) {
      logger.error('[Island] Failed to freeze other tabs:', error);
    }
  };

  const closeOtherTabsNow = (tabsToClose: Tab[]) => {
    const state = useStore.getState();
    const settings = state.appearanceSettings;
    const currentIslands = state.islands;
    const freshIsland = currentIslands?.find(
      (item) => isIsland(item) && String(item.id) === String(island.id)
    );
    const currentGroupTabIds = new Set(
      ((freshIsland && isIsland(freshIsland) ? freshIsland.tabs : island.tabs) ?? []).map((t) => String(t.id))
    );
    const isSearchMode = Boolean(state.parsedQuery && isSearchActive(state.parsedQuery));
    const validTabs = revalidateCandidateTabs({
      candidateTabs: tabsToClose,
      currentIslands,
      isSearchMode,
      searchResults: state.searchResults,
      excludeGroupTabIds: currentGroupTabIds,
      skipPinned: settings.skipPinnedTabsOnBulkActions !== false,
      skipActive: false,
    });
    const ids = toNumericIds(validTabs);
    if (ids.length > 0) {
      if (typeof state.closeLiveTabs === 'function') {
        void state.closeLiveTabs(ids, 'Close other tabs');
      } else {
        closeTabs(ids);
      }
    }
  };

  const handleCloseOtherTabs = () => {
    setShowMenu(false);
    if (closeOtherTabsList.length === 0) return;
    if (appearanceSettings.confirmCloseOtherTabs !== false) {
      setPendingCloseTabs(closeOtherTabsList);
    } else {
      closeOtherTabsNow(closeOtherTabsList);
    }
  };

  const allFrozen = island.tabs.length > 0 && island.tabs.every(t => t.discarded);

  // Calculate menu position - use mouse position directly
  const calculateMenuPosition = (clientX: number, clientY: number) => {
    // clientX and clientY are already viewport coordinates in CSS pixels
    // No adjustment needed for fixed positioning
    return { x: clientX, y: clientY };
  };

  // Duplicate group
  const handleDuplicate = () => {
    setShowMenu(false);
    const ids = (island.tabs || []).map(t => parseNumericId(t.id)).filter((id): id is number => id !== null);
    if (ids.length > 0) {
      const store = useStore.getState();
      if (typeof store.duplicateIsland === 'function') void store.duplicateIsland(island.id);
      else duplicateIsland(ids);
    }
  };


  return (
      <div
        ref={setNodeRef}
        style={style}
        data-island-id={isOverlay ? undefined : String(island.id)}
        data-collapsed={isOverlay ? undefined : (island.collapsed ? 'true' : 'false')}
        className={cn(
          "relative group transition-all duration-300",
          isOverlay && "z-[9999] scale-105"
        )}
      >
      <div
        {...attributes}
        {...listeners}
        className={cn(
          "relative flex items-center bg-gx-gray/80 border-t-2 border-x-2 border-transparent cursor-grab active:cursor-grabbing",
          getBorderRadiusClass(appearanceSettings.borderRadius),
          island.collapsed && cn(getBottomBorderRadiusClass(appearanceSettings.borderRadius), "border-b-2 shadow-lg"),
          isOverlay && cn("shadow-2xl ring-2 ring-gx-accent/50 bg-gx-dark border-b-2", getBorderRadiusClass(appearanceSettings.borderRadius))
        )}
        style={{
          gap: groupHeaderGap,
          paddingTop: groupHeaderPaddingTop,
          paddingBottom: groupHeaderPaddingBottom,
          paddingLeft: groupHeaderPaddingLeft,
          paddingRight: groupHeaderPaddingRight,
          borderTopWidth: groupBorderWidth,
          borderLeftWidth: groupBorderWidth,
          borderRightWidth: groupBorderWidth,
          borderBottomWidth: (island.collapsed || isOverlay) ? groupBorderWidth : 0,
          borderTopColor: borderColor,
          borderLeftColor: borderColor,
          borderRightColor: borderColor,
          borderBottomColor: (island.collapsed || isOverlay) ? borderColor : 'transparent'
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (isOverlay) return;
          setMenuPosition(calculateMenuPosition(e.clientX, e.clientY));
          setShowMenu(true);
        }}
      >
        <button
          onClick={handleToggleCollapse}
          aria-label={island.collapsed ? 'Expand group' : 'Collapse group'}
          title={island.collapsed ? 'Expand group' : 'Collapse group'}
          className={cn(
            supportsGroupCollapse !== false && "hover:bg-gx-hover",
            "rounded pointer-events-auto relative z-10",
            buttonPadding[appearanceSettings.buttonSize]
          )}
        >
          {island.collapsed ? (
            <ChevronRight size={buttonIconSize[appearanceSettings.buttonSize]} />
          ) : (
            <ChevronDown size={buttonIconSize[appearanceSettings.buttonSize]} />
          )}
        </button>
        {isEditing ? (
          <>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onBlur={handleRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRename();
                if (e.key === 'Escape') {
                  setEditTitle(island.title);
                  setIsEditing(false);
                  setIsRenaming(false);
                }
              }}
              autoFocus
              placeholder="Untitled Group"
              className="flex-1 min-w-0 text-sm font-bold bg-gx-dark/50 text-gx-text border-none outline-none rounded px-1 relative z-20"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            />
            <button
              onClick={(e) => { e.stopPropagation(); handleRename(); }}
              className={cn("shrink-0 rounded hover:bg-gx-hover", buttonPadding[appearanceSettings.buttonSize])}
              title="Confirm"
            >
              <Check size={buttonIconSize[appearanceSettings.buttonSize]} className="text-gx-green" />
            </button>
          </>
        ) : (
          <span
            className="flex-1 text-sm font-bold truncate relative z-10 cursor-text"
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (!isOverlay && onRename) {
                setEditTitle(island.title);
                setIsEditing(true);
                setIsRenaming(true);
              }
            }}
            title="Double-click to rename"
          >
            {island.title || "Untitled Group"}
            {appearanceSettings.showTabCount && (island.tabs?.length || 0) > 0 && (
              <span className="text-[10px] font-black text-gx-text/30 ml-2 tracking-tighter">
                {island.tabs?.length}
              </span>
            )}
          </span>
        )}
        <VaultConnectionMarker
          state={groupConnection}
          style={appearanceSettings.vaultIndicatorStyle}
          color={appearanceSettings.vaultIndicatorColor}
        />
        <div className={cn(
          "flex items-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-auto relative z-10",
          isEditing && "hidden"
        )}>
          {!isVault && !isOverlay && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                const ids = (island.tabs || []).map(t => parseNumericId(t.id)).filter((id): id is number => id !== null);
                if (ids.length > 0) {
                  const store = useStore.getState();
                  if (typeof store.ungroupTabs === 'function') void store.ungroupTabs(ids);
                  else ungroupTab(ids);
                }
              }}
              title="Ungroup All"
              className={buttonPadding[appearanceSettings.buttonSize]}
            >
              <LogOut size={buttonIconSize[appearanceSettings.buttonSize]} className="text-gx-muted hover:text-gx-text" />
            </button>
          )}
          {!isVault && onNonDestructiveSave && (
            <button
              onClick={(e) => { e.stopPropagation(); onNonDestructiveSave(); }}
              title="Save to Vault (Keep Live)"
              className={buttonPadding[appearanceSettings.buttonSize]}
            >
              <Save size={buttonIconSize[appearanceSettings.buttonSize]} className="text-gx-muted hover:text-gx-cyan" />
            </button>
          )}
          {isVault && onRestore && (
            <button
              onClick={(e) => { e.stopPropagation(); onRestore(); }}
              title="Open in Current Window"
              className={buttonPadding[appearanceSettings.buttonSize]}
            >
              <ExternalLink size={buttonIconSize[appearanceSettings.buttonSize]} className="text-gx-muted hover:text-gx-green" />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              title={isVault ? "Delete from Vault" : "Delete"}
              className={buttonPadding[appearanceSettings.buttonSize]}
            >
              <Trash2 size={buttonIconSize[appearanceSettings.buttonSize]} className="text-gx-muted hover:text-gx-red" />
            </button>
          )}
        </div>

        {/* Active/Overlay background effect */}
        {isOverlay && (
          <div className="absolute inset-0 bg-gradient-to-r from-gx-accent/10 via-transparent to-gx-red/10 rounded-lg animate-pulse-glow" />
        )}
        <VaultConnectionBorder
          state={groupConnection}
          style={appearanceSettings.vaultIndicatorStyle}
          color={appearanceSettings.vaultIndicatorColor}
          width={appearanceSettings.vaultIndicatorBorderWidth}
        />
      </div>

      {/* Context Menu */}
      <ContextMenu
        show={showMenu && !isOverlay}
        x={menuPosition?.x ?? 0}
        y={menuPosition?.y ?? 0}
        onClose={() => setShowMenu(false)}
      >
        <button
          onClick={handleRenameFromMenu}
          className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
        >
          <Edit3 size={10} /> RENAME
        </button>
        <button
          onClick={handleDuplicate}
          className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
        >
          <Copy size={10} /> DUPLICATE GROUP
        </button>
        {!isVault && (
          <>
            <button
              onClick={handleUngroupAll}
              className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-accent/20 rounded"
            >
              <LogOut size={10} /> UNGROUP ALL
            </button>
            <button
              onClick={handleFreezeAll}
              disabled={allFrozen}
              className={cn(
                "flex items-center gap-2 px-2 py-1 text-[10px] rounded",
                allFrozen
                  ? "text-gx-muted cursor-not-allowed"
                  : "hover:bg-gx-cyan/20 hover:text-gx-cyan"
              )}
            >
              <Snowflake size={10} /> {allFrozen ? 'ALL FROZEN' : 'FREEZE ALL'}
            </button>
            <button
              onClick={() => { void handleFreezeOtherTabs(); }}
              disabled={freezeOtherTabsList.length === 0}
              className={cn(
                "flex items-center gap-2 px-2 py-1 text-[10px] rounded",
                freezeOtherTabsList.length === 0
                  ? "text-gx-muted cursor-not-allowed"
                  : "hover:bg-gx-cyan/20 hover:text-gx-cyan"
              )}
            >
              <Snowflake size={10} /> FREEZE OTHER TABS{freezeOtherTabsList.length > 0 ? ` (${freezeOtherTabsList.length})` : ''}
            </button>
            <button
              onClick={handleCloseOtherTabs}
              disabled={closeOtherTabsList.length === 0}
              className={cn(
                "flex items-center gap-2 px-2 py-1 text-[10px] rounded",
                closeOtherTabsList.length === 0
                  ? "text-gx-muted cursor-not-allowed"
                  : "hover:bg-gx-red/20 text-gx-red"
              )}
            >
              <X size={10} /> CLOSE OTHER TABS{closeOtherTabsList.length > 0 ? ` (${closeOtherTabsList.length})` : ''}
            </button>
          </>
        )}
        {!isVault && onNonDestructiveSave && (
          <button
            onClick={() => { setShowMenu(false); onNonDestructiveSave(); }}
            className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
          >
            <Save size={10} /> SAVE TO VAULT
          </button>
        )}
        {isVault && onRestore && (
          <button
            onClick={() => { setShowMenu(false); onRestore(); }}
            className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-green/20 hover:text-gx-green rounded"
          >
            <ExternalLink size={10} /> OPEN IN WINDOW
          </button>
        )}
        {onDelete && (
          <button
            onClick={() => { setShowMenu(false); onDelete(); }}
            className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-red/20 text-gx-red rounded"
          >
            <Trash2 size={10} /> {isVault ? 'DELETE' : 'DELETE GROUP'}
          </button>
        )}
      </ContextMenu>

      <ConfirmCloseDialog
        open={pendingCloseTabs !== null}
        count={pendingCloseTabs?.length ?? 0}
        onCancel={() => setPendingCloseTabs(null)}
        onConfirm={() => {
          if (pendingCloseTabs) closeOtherTabsNow(pendingCloseTabs);
          setPendingCloseTabs(null);
        }}
      />

      {!island.collapsed && !isOverlay && (
        <div
          className={cn(
            `bg-gx-gray/30 border-x-2 border-b-2 border-transparent shadow-inner min-h-[${VIRTUAL_ROW_ESTIMATE_SIZE}px]`,
            getBottomBorderRadiusClass(appearanceSettings.borderRadius)
          )}
          style={{ borderColor: `${borderColor}33`, borderBottomColor: borderColor, paddingLeft: groupTabPaddingX, paddingRight: groupTabPaddingX, paddingTop: groupTabPaddingTop, paddingBottom: groupTabPaddingBottom, borderLeftWidth: groupBorderWidth, borderRightWidth: groupBorderWidth, borderBottomWidth: groupBorderWidth }}
        >
          <div className="flex flex-col relative" style={{ gap: groupTabGap }}>
            <SortableContext items={(island.tabs || []).map(t => t.id)} strategy={verticalListSortingStrategy}>
              {(island.tabs || []).map((tab) => (
                <TabCard
                  key={tab.id}
                  tab={tab}
                  onClick={() => onTabClick?.(tab)}
                  disabled={disabled}
                  isVault={isVault}
                  onSave={onTabSave ? () => onTabSave(tab) : undefined}
                  onRestore={onTabRestore ? () => onTabRestore(tab) : undefined}
                  onClose={onTabClose ? () => onTabClose(tab.id) : undefined}
                />
              ))}
            </SortableContext>
          </div>
        </div>
      )}

      {/* When in overlay, show tabs but without context */}
      {isOverlay && !island.collapsed && (
        <div
          className={cn(
            "bg-gx-gray/30 border-x-2 border-b-2 border-transparent",
            getBottomBorderRadiusClass(appearanceSettings.borderRadius)
          )}
          style={{ borderColor: `${borderColor}33`, paddingLeft: groupTabPaddingX, paddingRight: groupTabPaddingX, paddingTop: groupTabPaddingTop, paddingBottom: groupTabPaddingBottom, borderLeftWidth: groupBorderWidth, borderRightWidth: groupBorderWidth, borderBottomWidth: groupBorderWidth }}
        >
          <div className="flex flex-col" style={{ gap: groupTabGap }}>
            {(island.tabs || []).map((tab) => (
              <TabCard
                key={tab.id}
                tab={tab}
                isOverlay
                isVault={isVault}
                onSave={onTabSave ? () => onTabSave(tab) : undefined}
                onRestore={onTabRestore ? () => onTabRestore(tab) : undefined}
                onClose={onTabClose ? () => onTabClose(tab.id) : undefined}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
