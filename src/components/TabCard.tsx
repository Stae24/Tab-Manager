import React, { useState, useEffect, useRef } from 'react';
import { Snowflake, LogOut, Trash2, X, Save, ExternalLink, Loader2, Link, Volume2, VolumeX, Copy, CopyPlus, ArrowDownToLine } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cn, getBorderRadiusClass } from '../utils/cn';
import { tabService } from '../services/tabService';
import { parseNumericId, isIsland, useStore } from '../store/useStore';
import { isSearchActive } from '../search';
import { Favicon } from './Favicon';
import { TabIndicators } from './TabIndicators';
import { VaultConnectionBorder, type VaultConnectionState } from './VaultConnectionIndicator';
import { useVaultConnectionStatus } from '../hooks/useVaultConnection';
import { useScrollContainer } from '../contexts/ScrollContainerContext';
import { ContextMenu } from './ContextMenu';
import { INTERSECTION_OBSERVER_MARGIN_PX, TAB_LOAD_DELAY_BASE_MS, Z_INDEX_SCALE, TAB_GAP_DEFAULT, TAB_FAVICON_MARGIN_LEFT_DEFAULT, TAB_FAVICON_MARGIN_RIGHT_DEFAULT } from '../constants';
import { logger } from '../utils/logger';
import type { Tab } from '../types/index';

interface TabCardProps {
  tab: Tab;
  onClick?: () => void;
  onClose?: () => void;
  onSave?: () => void;
  onRestore?: () => void;
  isOverlay?: boolean;
  disabled?: boolean;
  isVault?: boolean;
  isLoading?: boolean;
}

interface NavigatorWithConnection extends Navigator {
  connection?: {
    saveData: boolean;
  };
}

export const TabCard: React.FC<TabCardProps> = React.memo(({ tab, onClick, onClose, onSave, onRestore, isOverlay, disabled, isVault, isLoading }) => {
  const [showMenu, setShowMenu] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [priority, setPriority] = useState<number | null>(null);
  const [hasStartedLoading, setHasStartedLoading] = useState(false);
  const appearanceSettings = useStore((state) => state.appearanceSettings);
  const islands = useStore((state) => (isVault ? null : state.islands));
  const removeFromVault = useStore((state) => state.removeFromVault);
  const isConnected = useVaultConnectionStatus(tab.url, Boolean(isVault));
  const vaultConnection: VaultConnectionState | null = isConnected
    ? (isVault ? 'open-live' : 'in-vault')
    : null;

  const tabsBelow = React.useMemo(() => {
    if (isVault || !islands) return [];
    const allTabs = islands.flatMap((item) => (isIsland(item) ? item.tabs : [item]));
    const liveTab = tab as Tab;
    return allTabs.filter(
      (t) => t.index > liveTab.index && t.windowId === liveTab.windowId && String(t.id) !== String(liveTab.id)
    );
  }, [isVault, islands, tab]);

  const tabsBelowCount = tabsBelow.length;
  const { containerRef } = useScrollContainer();

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: tab.id,
    data: { type: 'tab', tab },
    disabled,
  });

  // Density classes mapping
  const densityClasses: Record<string, string> = {
    minified: 'py-0 px-1',
    compact: 'py-1 px-2 text-[9px]',
    normal: 'py-2 px-3 text-xs',
    spacious: 'py-3 px-4 text-sm',
  };

  const buttonPadding: Record<string, string> = {
    small: 'px-1',
    medium: 'px-1.5',
    large: 'px-2',
  };

  const getButtonPaddingClass = (): string => {
    if (appearanceSettings.customButtonHoverSize) {
      return '';
    }
    return buttonPadding[appearanceSettings.buttonSize];
  };

  const getButtonPaddingStyle = (): React.CSSProperties => {
    if (appearanceSettings.customButtonHoverSize) {
      return { padding: `${appearanceSettings.buttonHoverPaddingPx}px` };
    }
    return {};
  };

  const buttonIconSize: Record<string, number> = {
    small: 14,
    medium: 16,
    large: 18,
  };

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging && !isOverlay ? appearanceSettings.dragOpacity : 1,
    zIndex: isOverlay ? Z_INDEX_SCALE.dragOverlay : undefined,
  };

  const observersRef = useRef<IntersectionObserver[]>([]);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    if (isOverlay || !appearanceSettings.showFavicons) {
      setPriority(0);
      setHasStartedLoading(true);
      return;
    }

    const visibleObserver = new IntersectionObserver(([entry]) => {
      if (!isMountedRef.current) return;
      if (entry.isIntersecting) {
        setPriority(0);
      }
    }, {
      threshold: 0.01,
      root: containerRef?.current || null
    });

    const nearObserver = new IntersectionObserver(([entry]) => {
      if (!isMountedRef.current) return;
      if (entry.isIntersecting) {
        const rect = entry.boundingClientRect;
        const viewportHeight = window.innerHeight;
        let distance = 0;
        if (rect.top > viewportHeight) {
          distance = rect.top - viewportHeight;
        } else if (rect.bottom < 0) {
          distance = Math.abs(rect.bottom);
        }
        const p = Math.ceil(distance / 100);
        setPriority(prev => (prev === 0 ? 0 : p));
      }
    }, {
      rootMargin: `${INTERSECTION_OBSERVER_MARGIN_PX}px`,
      root: containerRef?.current || null
    });

    observersRef.current = [visibleObserver, nearObserver];

    if (cardRef.current) {
      visibleObserver.observe(cardRef.current);
      nearObserver.observe(cardRef.current);
    }

    return () => {
      isMountedRef.current = false;
      observersRef.current.forEach(observer => {
        observer.disconnect();
      });
      observersRef.current = [];
    };
  }, [isOverlay, appearanceSettings.showFavicons, containerRef]);

  useEffect(() => {
    if (priority === 0) {
      setHasStartedLoading(true);
    } else if (priority !== null && priority > 0) {
      const isDataSaver = (navigator as NavigatorWithConnection).connection?.saveData === true;
      if (isDataSaver) return;

      const timer = setTimeout(() => {
        setHasStartedLoading(true);
      }, priority * TAB_LOAD_DELAY_BASE_MS);
      return () => clearTimeout(timer);
    }
  }, [priority]);

  // Calculate menu position - use mouse position directly
  const calculateMenuPosition = (clientX: number, clientY: number) => {
    // clientX and clientY are already viewport coordinates in CSS pixels
    // No adjustment needed for fixed positioning
    return { x: clientX, y: clientY };
  };

  const combinedRef = (node: HTMLDivElement | null) => {
    setNodeRef(node);
    cardRef.current = node;
  };

  return (
    <div className="relative" ref={combinedRef} style={style}>

      <div
        {...listeners}
        {...attributes}
        className={cn(
          `group relative flex items-center transition-all cursor-grab active:cursor-grabbing touch-none`,
          getBorderRadiusClass(appearanceSettings.borderRadius),
          densityClasses[appearanceSettings.tabDensity],
          'bg-gx-gray border border-gx-border',
          tab.active && 'bg-gx-accent/10 border-gx-accent/40 shadow-[0_0_15px_rgba(127,34,254,0.15)]',
          tab.discarded && 'opacity-60 grayscale-[0.3]',
          isOverlay && 'shadow-2xl scale-105 border-gx-accent opacity-100 ring-2 ring-gx-accent/50 z-[9999] bg-gx-gray/90',
          !isOverlay && 'hover:border-gx-accent/30 hover:bg-gx-gray/80',
          isLoading && !isOverlay && 'border-gx-cyan/50 shadow-[0_0_20px_rgba(6,182,212,0.3)] animate-pulse-glow cursor-not-allowed opacity-90'
        )}
        style={{ gap: appearanceSettings.tabGap ?? TAB_GAP_DEFAULT }}
        onClick={(e) => {
          if (isDragging || isOverlay) return;
          onClick?.();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (isOverlay) return;
          setMenuPosition(calculateMenuPosition(e.clientX, e.clientY));
          setShowMenu(true);
        }}
      >
        {/* Glow background for active/drag state */}
        {isOverlay && (
          <div className={cn(
            "absolute inset-0 bg-gradient-to-r from-gx-accent/10 via-transparent to-gx-red/10 animate-pulse-glow",
            getBorderRadiusClass(appearanceSettings.borderRadius)
          )} />
        )}

        {/* Loading state - absorption animation */}
        {isLoading && !isOverlay && (
          <>
            <div className={cn(
              "absolute inset-0 bg-gx-cyan/5 animate-pulse-glow",
              getBorderRadiusClass(appearanceSettings.borderRadius)
            )} />
            <div className="absolute inset-0 flex items-center justify-center z-20">
              <Loader2 className="w-4 h-4 text-gx-cyan animate-spin" />
            </div>
          </>
        )}

        {appearanceSettings.tabElementOrder === 'indicators-first' && (
          <TabIndicators tab={tab} settings={appearanceSettings} vaultConnection={vaultConnection} />
        )}

        {appearanceSettings.showFavicons && (
          <div
            className="w-4 h-4 flex-shrink-0 flex items-center justify-center relative z-10"
            style={{
              marginLeft: appearanceSettings.tabFaviconMarginLeft ?? TAB_FAVICON_MARGIN_LEFT_DEFAULT,
              marginRight: appearanceSettings.tabFaviconMarginRight ?? TAB_FAVICON_MARGIN_RIGHT_DEFAULT,
            }}
          >
            {hasStartedLoading ? (
              <Favicon src={tab.favicon} url={tab.url} className="w-4 h-4 pointer-events-none" source={appearanceSettings.faviconSource} fallback={appearanceSettings.faviconFallback} size={appearanceSettings.faviconSize} />
            ) : (
              <div className="w-4 h-4" />
            )}
          </div>
        )}
        {appearanceSettings.tabElementOrder === 'favicon-indicators-title' && (
          <TabIndicators tab={tab} settings={appearanceSettings} vaultConnection={vaultConnection} />
        )}
        <span className="flex-1 text-xs font-medium truncate pointer-events-none relative z-10">{tab.title}</span>
        {appearanceSettings.tabElementOrder === 'favicon-first' && (
          <TabIndicators tab={tab} settings={appearanceSettings} vaultConnection={vaultConnection} />
        )}

        {/* Action Buttons - visible on hover */}
        {!isOverlay && (
          <div className="hidden group-hover:flex items-stretch gap-1.5 relative z-20">
            {!isVault && onSave && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSave();
                }}
                className={cn(
                  "flex items-center rounded-lg hover:bg-gx-cyan/20 text-gx-muted hover:text-gx-cyan transition-all group/save",
                  getButtonPaddingClass()
                )}
                style={getButtonPaddingStyle()}
                title="Save to Vault"
              >
                <Save size={buttonIconSize[appearanceSettings.buttonSize]} className="group-hover/save:scale-110 transition-transform" />
              </button>
            )}
            {isVault && onRestore && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onRestore();
                }}
                className={cn(
                  "flex items-center rounded-lg hover:bg-gx-green/20 text-gx-muted hover:text-gx-green transition-all group/restore",
                  getButtonPaddingClass()
                )}
                style={getButtonPaddingStyle()}
                title="Open in Window"
              >
                <ExternalLink size={buttonIconSize[appearanceSettings.buttonSize]} className="group-hover/restore:scale-110 transition-transform" />
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (onClose) onClose();
                else {
                  const numericId = parseNumericId(tab.id);
                  if (numericId !== null) {
                    tabService.closeTab(numericId);
                    const { parsedQuery, searchResults, setSearchResults } = useStore.getState();
                    if (parsedQuery && isSearchActive(parsedQuery)) {
                      const filtered = searchResults.filter(r => String(r.tab.id) !== String(tab.id));
                      setSearchResults(filtered);
                    }
                  }
                }
              }}
              className={cn(
                "flex items-center rounded-lg hover:bg-gx-red/20 text-gx-muted hover:text-gx-red transition-all group/close",
                getButtonPaddingClass()
              )}
              style={getButtonPaddingStyle()}
              title={isVault ? "Delete from Vault" : "Close Tab"}
            >
              <X size={buttonIconSize[appearanceSettings.buttonSize]} className="group-hover/close:scale-110 transition-transform" />
            </button>
          </div>
        )}

        {/* Active tab indicator */}
        {tab.active && appearanceSettings.showActiveIndicator && (
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-3 bg-gx-accent rounded-r-full shadow-[0_0_8px_#7f22fe] z-20" />
        )}

        <VaultConnectionBorder
          state={vaultConnection}
          style={appearanceSettings.vaultIndicatorStyle}
          color={appearanceSettings.vaultIndicatorColor}
          width={appearanceSettings.vaultIndicatorBorderWidth}
        />
      </div>

      <ContextMenu
        show={showMenu && !isOverlay}
        x={menuPosition?.x ?? 0}
        y={menuPosition?.y ?? 0}
        onClose={() => setShowMenu(false)}
      >
        {!isVault && onSave && (
          <button onClick={() => { onSave(); setShowMenu(false); }} className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded">
            <Save size={10} /> SAVE TO VAULT
          </button>
        )}
        {!isVault && (
          <>
            <button
              onClick={async () => {
                const numericId = parseNumericId(tab.id);
                if (numericId !== null) {
                  try {
                    await tabService.discardTab(numericId);
                  } catch (error) {
                    logger.error('[TabCard] Failed to freeze tab:', error);
                  }
                }
                setShowMenu(false);
              }}
              disabled={tab.discarded}
              className={cn(
                "flex items-center gap-2 px-2 py-1 text-[10px] rounded",
                tab.discarded
                  ? "text-gx-muted cursor-not-allowed"
                  : "hover:bg-gx-accent/20"
              )}
            >
              <Snowflake size={10} /> {tab.discarded ? 'FROZEN' : 'FREEZE'}
            </button>
            {tab.groupId !== -1 && (
              <button
                onClick={() => {
                  const numericId = parseNumericId(tab.id);
                  if (numericId !== null) tabService.ungroupTab(numericId);
                  setShowMenu(false);
                }}
                className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-accent/20 rounded"
              >
                <LogOut size={10} /> UNGROUP
              </button>
            )}
            <button
              onClick={() => {
                const numericId = parseNumericId(tab.id);
                if (numericId !== null) {
                  if (tab.pinned) tabService.unpinTab(numericId);
                  else tabService.pinTab(numericId);
                }
                setShowMenu(false);
              }}
              className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
            >
              <Link size={10} /> {tab.pinned ? 'UNPIN' : 'PIN'}
            </button>
            <button
              onClick={() => {
                const numericId = parseNumericId(tab.id);
                if (numericId !== null) {
                  if (tab.muted) tabService.unmuteTab(numericId);
                  else tabService.muteTab(numericId);
                }
                setShowMenu(false);
              }}
              className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
            >
              {tab.muted ? <Volume2 size={10} /> : <VolumeX size={10} />} {tab.muted ? 'UNMUTE' : 'MUTE'}
            </button>
            <button
              onClick={() => {
                const numericId = parseNumericId(tab.id);
                if (numericId !== null) tabService.duplicateTab(numericId);
                setShowMenu(false);
              }}
              className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
            >
              <CopyPlus size={10} /> DUPLICATE
            </button>
            <button
              onClick={() => {
                const numericId = parseNumericId(tab.id);
                if (numericId !== null) tabService.copyTabUrl(numericId);
                setShowMenu(false);
              }}
              className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
            >
              <Copy size={10} /> COPY URL
            </button>
            <button
              onClick={() => {
                const ids = tabsBelow.map((t) => parseNumericId(t.id)).filter((id): id is number => id !== null);
                if (ids.length > 0) {
                  tabService.closeTabs(ids);
                  const { parsedQuery, searchResults, setSearchResults } = useStore.getState();
                  if (parsedQuery && isSearchActive(parsedQuery)) {
                    const closedIdSet = new Set(ids.map(String));
                    const filtered = searchResults.filter(r => !closedIdSet.has(String(r.tab.id)));
                    setSearchResults(filtered);
                  }
                }
                setShowMenu(false);
              }}
              disabled={tabsBelowCount === 0}
              className={cn(
                "flex items-center gap-2 px-2 py-1 text-[10px] rounded",
                tabsBelowCount === 0 ? "text-gx-muted" : "hover:bg-gx-red/20 text-gx-red"
              )}
            >
              <ArrowDownToLine size={10} /> CLOSE TABS BELOW ({tabsBelowCount})
            </button>
          </>
        )}
        {isVault && onRestore && (
          <button onClick={() => { onRestore(); setShowMenu(false); }} className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-green/20 hover:text-gx-green rounded">
            <ExternalLink size={10} /> OPEN IN WINDOW
          </button>
        )}
        {isVault && (
          <>
            <button
              onClick={() => {
                const numericId = parseNumericId(tab.id);
                if (numericId !== null) {
                  const { toggleVaultTabHint } = useStore.getState();
                  void toggleVaultTabHint(tab.id, 'wasPinned');
                }
                setShowMenu(false);
              }}
              className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
            >
              <Link size={10} /> {(tab as { wasPinned?: boolean }).wasPinned ? 'UNPIN' : 'PIN'}
            </button>
            <button
              onClick={() => {
                const numericId = parseNumericId(tab.id);
                if (numericId !== null) {
                  const { toggleVaultTabHint } = useStore.getState();
                  void toggleVaultTabHint(tab.id, 'wasMuted');
                }
                setShowMenu(false);
              }}
              className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-cyan/20 hover:text-gx-cyan rounded"
            >
              {(tab as { wasMuted?: boolean }).wasMuted ? <Volume2 size={10} /> : <VolumeX size={10} />} {(tab as { wasMuted?: boolean }).wasMuted ? 'UNMUTE' : 'MUTE'}
            </button>
            <button
              onClick={() => {
                const numericId = parseNumericId(tab.id);
                if (numericId !== null) {
                  const { toggleVaultTabHint } = useStore.getState();
                  void toggleVaultTabHint(tab.id, 'wasFrozen');
                }
                setShowMenu(false);
              }}
              className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-accent/20 rounded"
            >
              <Snowflake size={10} /> {(tab as { wasFrozen?: boolean }).wasFrozen ? 'UNFREEZE' : 'FREEZE'}
            </button>
          </>
        )}
        {isVault && (
          <button
            onClick={() => {
              const ids = tabsBelow.map((t) => t.id);
              ids.forEach((id) => removeFromVault(id));
              setShowMenu(false);
            }}
            disabled={tabsBelowCount === 0}
            className={cn(
              "flex items-center gap-2 px-2 py-1 text-[10px] rounded",
              tabsBelowCount === 0 ? "text-gx-muted cursor-not-allowed" : "hover:bg-gx-red/20 text-gx-red"
            )}
          >
            <ArrowDownToLine size={10} /> DELETE TABS BELOW ({tabsBelowCount})
          </button>
        )}
        <button
          onClick={() => {
            if (onClose) onClose();
            else {
              const numericId = parseNumericId(tab.id);
              if (numericId !== null) {
                tabService.closeTab(numericId);
                const { parsedQuery, searchResults, setSearchResults } = useStore.getState();
                if (parsedQuery && isSearchActive(parsedQuery)) {
                  const filtered = searchResults.filter(r => String(r.tab.id) !== String(numericId));
                  setSearchResults(filtered);
                }
              }
            }
            setShowMenu(false);
          }}
          className="flex items-center gap-2 px-2 py-1 text-[10px] hover:bg-gx-red/20 text-gx-red rounded"
        >
          <Trash2 size={10} /> {isVault ? 'DELETE' : 'CLOSE'}
        </button>
      </ContextMenu>
    </div>
  );
});
