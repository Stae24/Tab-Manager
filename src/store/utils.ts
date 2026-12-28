import { UniqueIdentifier } from '@dnd-kit/core';
import { Island, Tab, VaultItem, VaultTab, VaultIsland, AppearanceSettings, LiveItem, HotkeyBinding, AccentMode } from '../types/index';
import { logger } from '../utils/logger';
import { storageService } from '../services/storageService';
import {
  DEBOUNCE_DEFAULT_MS,
  CHROME_32BIT_INT_MAX,
  DEFAULT_DRAG_OPACITY,
  DROP_ANIMATION_DURATION_DEFAULT_MS,
  MAX_SYNC_RETRIES,
  INITIAL_SYNC_BACKOFF,
  SYNC_SETTINGS_DEBOUNCE_MS,
  SEARCH_DEBOUNCE_MS,
  SEARCH_BAR_BUTTON_GAP_DEFAULT,
  SEARCH_BAR_SCOPE_GAP_DEFAULT,
  SEARCH_BAR_PADDING_X_DEFAULT,
  SEARCH_BAR_PADDING_Y_DEFAULT,
  SEARCH_BAR_INNER_GAP_DEFAULT,
  SEARCH_BAR_MIN_WIDTH_DEFAULT,
  SEARCH_BAR_FONT_SIZE_DEFAULT,
  SEARCH_BAR_ICON_SIZE_DEFAULT,
  GROUP_TAB_GAP_DEFAULT,
  GROUP_HEADER_GAP_DEFAULT,
  GROUP_BORDER_WIDTH_DEFAULT,
  TAB_ACTION_BUTTON_GAP_DEFAULT,
  TAB_FAVICON_DISPLAY_SIZE_DEFAULT,
  ACTIVE_INDICATOR_WIDTH_DEFAULT,
  ACTIVE_INDICATOR_HEIGHT_DEFAULT,
  TAB_INDICATOR_ICON_SIZE_DEFAULT,
  TAB_BORDER_WIDTH_DEFAULT,
  CONTEXT_MENU_ITEM_PADDING_X_DEFAULT,
  CONTEXT_MENU_ITEM_PADDING_Y_DEFAULT,
  CONTEXT_MENU_ITEM_FONT_SIZE_DEFAULT,
  CONTEXT_MENU_ITEM_GAP_DEFAULT,
  DIALOG_PADDING_DEFAULT,
  DROPZONE_PADDING_DEFAULT,
  EMPTY_STATE_PADDING_DEFAULT,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_DEFAULT_DOCK_SIDE,
  SIDEBAR_DEFAULT_LAYOUT_MODE,
  SIDEBAR_MAX_WIDTH_PCT_DEFAULT,
  SIDEBAR_PANEL_PADDING_DEFAULT,
  MANAGER_PANEL_PADDING_DEFAULT,
  SIDEBAR_HEADER_PADDING_DEFAULT,
  SIDEBAR_ROW_GAP_DEFAULT,
  SIDEBAR_BUTTON_GAP_DEFAULT,
  SIDEBAR_BUTTON_PADDING_Y_DEFAULT,
  SIDEBAR_BUTTON_ICON_SIZE_DEFAULT,
  PANEL_HEADER_PADDING_Y_DEFAULT,
  PANEL_HEADER_PADDING_X_DEFAULT,
  PANEL_HEADER_PADDING_TOP_DEFAULT,
  PANEL_HEADER_PADDING_BOTTOM_DEFAULT,
  PANEL_HEADER_PADDING_LEFT_DEFAULT,
  PANEL_HEADER_PADDING_RIGHT_DEFAULT,
  PANEL_HEADER_ICON_TITLE_GAP_DEFAULT,
  PANEL_HEADER_TITLE_ACTION_GAP_DEFAULT,
  PANEL_HEADER_ACTION_GAP_DEFAULT,
  PANEL_LIST_GAP_DEFAULT,
  PANEL_LIST_PADDING_TOP_DEFAULT,
  PANEL_LIST_PADDING_BOTTOM_DEFAULT,
  PANEL_LIST_PADDING_X_DEFAULT,
  GROUP_TAB_PADDING_X_DEFAULT,
  GROUP_TAB_PADDING_TOP_DEFAULT,
  GROUP_TAB_PADDING_BOTTOM_DEFAULT,
  SETTINGS_HEADER_PADDING_DEFAULT,
  SETTINGS_TABS_PADDING_DEFAULT,
  SETTINGS_TAB_GAP_DEFAULT,
  SETTINGS_CONTENT_PADDING_DEFAULT,
  SETTINGS_SECTION_GAP_DEFAULT,
  DEFAULT_RESTORE_PINNED_STATE,
  DEFAULT_RESTORE_MUTED_STATE,
  DEFAULT_RESTORE_FROZEN_STATE,
  LOCAL_UI_SETTINGS_KEY,
  TAB_GAP_DEFAULT,
  TAB_INDICATOR_GAP_DEFAULT,
  TAB_FAVICON_MARGIN_LEFT_DEFAULT,
  TAB_FAVICON_MARGIN_RIGHT_DEFAULT,
  VAULT_INDICATOR_COLOR_DEFAULT,
  VAULT_INDICATOR_BORDER_WIDTH_DEFAULT
} from '../constants';
import {
  isVaultIndicatorStyle,
  isValidVaultIndicatorBorderWidth,
  isValidVaultIndicatorColor,
  sanitizeVaultIndicatorBorderWidth,
  sanitizeVaultIndicatorColor
} from '../utils/vaultConnection';

export const VALID_THEMES = ['dark', 'light', 'system', 'dark-pro', 'ocean', 'forest', 'sunset', 'dracula', 'nord', 'monokai', 'solarized-light', 'solarized-dark', 'midnight', 'cyberpunk', 'coffee'] as const;

export const debounce = <T extends (...args: never[]) => unknown>(fn: T, ms = DEBOUNCE_DEFAULT_MS) => {
  let timeoutId: ReturnType<typeof setTimeout>;
  return function (this: unknown, ...args: Parameters<T>) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn.apply(this, args), ms);
  };
};

// Helper to check if an ID starts with a given prefix
const startsWithPrefix = (id: UniqueIdentifier, prefix: string): boolean => {
  return String(id).startsWith(prefix);
};

export const isVaultId = (id: UniqueIdentifier): boolean => {
  return startsWithPrefix(id, 'vault-');
};

export const isLiveId = (id: UniqueIdentifier): boolean => {
  return startsWithPrefix(id, 'live-');
};

// Helper to extract numeric ID from prefixed strings
export const parseNumericId = (id: UniqueIdentifier): number | null => {
  if (id === null || id === undefined) return null;
  const idStr = String(id);

  // Search for the first valid numeric segment
  const segments = idStr.split('-');
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (/^\d+$/.test(s)) {
      // Check if it was preceded by an empty segment (e.g., --1) which indicates a negative number
      if (i > 0 && segments[i - 1] === '') continue;

      const num = Number(s);
      // Chrome API constraints: 1 to 2^31-1 (32-bit signed int limit)
      if (num > 0 && Number.isSafeInteger(num) && num <= CHROME_32BIT_INT_MAX) {
        return num;
      }
    }
  }

  // Log failure to aid debugging, especially for "live-" prefixed IDs which should always have a numeric component
  if (isLiveId(idStr)) {
    logger.error('Store', `Failed to parse mandatory numeric ID from live item: ${idStr}`);
  } else {
    logger.debug('Store', `No numeric ID found in: ${idStr}`);
  }

  return null;
};

export const isTab = (item: unknown): item is Tab => {
  if (!item || typeof item !== 'object') return false;
  const t = item as Partial<Tab>;
  return (
    (typeof t.id === 'string' || typeof t.id === 'number') &&
    typeof t.title === 'string' &&
    typeof t.url === 'string' &&
    typeof t.favicon === 'string' &&
    typeof t.active === 'boolean' &&
    typeof t.discarded === 'boolean' &&
    typeof t.windowId === 'number' &&
    typeof t.index === 'number' &&
    typeof t.groupId === 'number'
  );
};

export const isIsland = (item: unknown): item is Island => {
  if (!item || typeof item !== 'object') return false;
  const i = item as Partial<Island>;
  return (
    (typeof i.id === 'string' || typeof i.id === 'number') &&
    typeof i.title === 'string' &&
    typeof i.color === 'string' &&
    typeof i.collapsed === 'boolean' &&
    Array.isArray(i.tabs) &&
    i.tabs.every(isTab)
  );
};

export const isVaultTab = (item: unknown): item is VaultTab => {
  if (!item || typeof item !== 'object') return false;
  const v = item as Partial<VaultTab>;
  return (
    (typeof v.id === 'string' || typeof v.id === 'number') &&
    typeof v.title === 'string' &&
    typeof v.url === 'string' &&
    typeof v.favicon === 'string' &&
    typeof v.savedAt === 'number' &&
    (typeof v.originalId === 'string' || typeof v.originalId === 'number') &&
    !('tabs' in item)
  );
};

export const isVaultIsland = (item: unknown): item is VaultIsland => {
  if (!item || typeof item !== 'object') return false;
  const v = item as Partial<VaultIsland>;
  return (
    (typeof v.id === 'string' || typeof v.id === 'number') &&
    typeof v.title === 'string' &&
    typeof v.color === 'string' &&
    typeof v.collapsed === 'boolean' &&
    Array.isArray(v.tabs) &&
    v.tabs.every(isVaultTab) &&
    typeof v.savedAt === 'number' &&
    (typeof v.originalId === 'string' || typeof v.originalId === 'number')
  );
};

export const isVaultItem = (item: unknown): item is VaultItem => {
  return isVaultTab(item) || isVaultIsland(item);
};

export const isVaultItems = (items: unknown): items is VaultItem[] => {
  return Array.isArray(items) && items.every(isVaultItem);
};

export const tabToVaultTab = (tab: Tab, timestamp: number, includeFrozen = false): VaultTab => {
  const vaultTab: VaultTab = {
    id: `vault-${tab.id}-${timestamp}`,
    title: tab.title,
    url: tab.url,
    favicon: tab.favicon,
    savedAt: timestamp,
    originalId: parseNumericId(tab.id) ?? tab.id,
  };
  if (tab.pinned) vaultTab.wasPinned = true;
  if (tab.muted) vaultTab.wasMuted = true;
  if (includeFrozen && tab.discarded) vaultTab.wasFrozen = true;
  return vaultTab;
};

export const islandToVaultIsland = (island: Island, timestamp: number, includeFrozen = false): VaultIsland => {
  return {
    id: `vault-${island.id}-${timestamp}`,
    title: island.title,
    color: island.color,
    collapsed: island.collapsed,
    tabs: island.tabs.map(tab => tabToVaultTab(tab, timestamp, includeFrozen)),
    savedAt: timestamp,
    originalId: parseNumericId(island.id) ?? island.id,
  };
};

export const liveItemToVaultItem = (item: LiveItem, timestamp: number, includeFrozen = false): VaultItem => {
  if (isIsland(item)) {
    return islandToVaultIsland(item, timestamp, includeFrozen);
  }
  return tabToVaultTab(item, timestamp, includeFrozen);
};

export const isAppearanceSettings = (settings: unknown): settings is AppearanceSettings => {
  if (!settings || typeof settings !== 'object') return false;
  const s = settings as Partial<AppearanceSettings>;

  const isHotkeyBinding = (h: unknown): h is HotkeyBinding => {
    if (!h || typeof h !== 'object') return false;
    const hb = h as Partial<HotkeyBinding>;
    return (
      typeof hb.code === 'string' &&
      typeof hb.ctrl === 'boolean' &&
      typeof hb.meta === 'boolean' &&
      typeof hb.alt === 'boolean' &&
      typeof hb.shift === 'boolean'
    );
  };

  return (
    !!s.theme && VALID_THEMES.includes(s.theme as typeof VALID_THEMES[number]) &&
    !!s.themeElements && typeof s.themeElements.background === 'boolean' && typeof s.themeElements.panels === 'boolean' && typeof s.themeElements.text === 'boolean' && (s.themeElements.accent === 'custom' || s.themeElements.accent === 'theme' || s.themeElements.accent === 'none') &&
    typeof s.uiScale === 'number' &&
    typeof s.settingsScale === 'number' &&
    !!s.tabDensity && ['minified', 'compact', 'normal', 'spacious'].includes(s.tabDensity) &&
    !!s.animationIntensity && ['full', 'subtle', 'off'].includes(s.animationIntensity) &&
    typeof s.showFavicons === 'boolean' &&
    !!s.showAudioIndicators && ['off', 'playing', 'muted', 'both'].includes(s.showAudioIndicators) &&
    (s.vaultIndicatorStyle === undefined || isVaultIndicatorStyle(s.vaultIndicatorStyle)) &&
    (typeof s.unsaveSavedTabs === 'boolean' || s.unsaveSavedTabs === undefined) &&
    (typeof s.contextMenuSaveLink === 'boolean' || s.contextMenuSaveLink === undefined) &&
    (typeof s.contextMenuUnsaveLink === 'boolean' || s.contextMenuUnsaveLink === undefined) &&
    (s.vaultIndicatorColor === undefined || isValidVaultIndicatorColor(s.vaultIndicatorColor)) &&
    (s.vaultIndicatorBorderWidth === undefined || isValidVaultIndicatorBorderWidth(s.vaultIndicatorBorderWidth)) &&
    typeof s.showFrozenIndicators === 'boolean' &&
    typeof s.showActiveIndicator === 'boolean' &&
    typeof s.showTabCount === 'boolean' &&
    typeof s.accentColor === 'string' &&
    !!s.borderRadius && ['none', 'small', 'medium', 'large', 'full'].includes(s.borderRadius) &&
    typeof s.compactGroupHeaders === 'boolean' &&
    !!s.buttonSize && ['small', 'medium', 'large'].includes(s.buttonSize) &&
    !!s.iconPack && ['gx', 'default', 'minimal'].includes(s.iconPack) &&
    typeof s.dragOpacity === 'number' &&
    (typeof s.dropAnimationDuration === 'number' || s.dropAnimationDuration === undefined) &&
    !!s.loadingSpinnerStyle && ['pulse', 'dots', 'bars', 'ring'].includes(s.loadingSpinnerStyle) &&
    !!s.menuPosition && ['left', 'center', 'right'].includes(s.menuPosition) &&
    typeof s.vaultSyncEnabled === 'boolean' &&
    !!s.faviconSource && ['chrome', 'google', 'google-hd', 'duckduckgo', 'icon-horse'].includes(s.faviconSource) &&
    !!s.faviconFallback && ['chrome', 'google', 'google-hd', 'duckduckgo', 'icon-horse', 'none'].includes(s.faviconFallback) &&
    !!s.faviconSize && ['16', '32', '64', '128'].includes(s.faviconSize) &&
    typeof s.sortGroupsByCount === 'boolean' &&
    typeof s.sortVaultGroupsByCount === 'boolean' &&
    !!s.tabElementOrder && ['favicon-indicators-title', 'favicon-first', 'indicators-first'].includes(s.tabElementOrder) &&
    typeof s.autoPinTabManager === 'boolean' &&
    (typeof s.focusExistingTab === 'boolean' || s.focusExistingTab === undefined) &&
    !!s.toolbarClickAction && ['toggle-sidebar', 'open-manager-page'].includes(s.toolbarClickAction) &&
    !!s.sidebarLayoutMode && ['overlay', 'push'].includes(s.sidebarLayoutMode) &&
    !!s.sidebarDockSide && ['left', 'right'].includes(s.sidebarDockSide) &&
    typeof s.sidebarWidthPx === 'number' &&
    (typeof s.sidebarWidthMaxPct === 'number' || s.sidebarWidthMaxPct === undefined) &&
    isHotkeyBinding(s.sidebarToggleHotkey) &&
    isHotkeyBinding(s.managerPageHotkey) &&
    (typeof s.sidebarPanelPadding === 'number' || s.sidebarPanelPadding === undefined) &&
    (typeof s.managerPanelPadding === 'number' || s.managerPanelPadding === undefined) &&
    (typeof s.panelListPaddingX === 'number' || s.panelListPaddingX === undefined) &&
    (typeof s.groupTabPaddingX === 'number' || s.groupTabPaddingX === undefined) &&
    (typeof s.groupTabPaddingTop === 'number' || s.groupTabPaddingTop === undefined) &&
    (typeof s.groupTabPaddingBottom === 'number' || s.groupTabPaddingBottom === undefined) &&
    (typeof s.debugMode === 'boolean' || s.debugMode === undefined) &&
    (typeof s.restorePinnedState === 'boolean' || s.restorePinnedState === undefined) &&
    (typeof s.restoreMutedState === 'boolean' || s.restoreMutedState === undefined) &&
    (typeof s.restoreFrozenState === 'boolean' || s.restoreFrozenState === undefined) &&
    (typeof s.skipPinnedTabsOnBulkActions === 'boolean' || s.skipPinnedTabsOnBulkActions === undefined) &&
    (typeof s.skipActiveTabOnFreeze === 'boolean' || s.skipActiveTabOnFreeze === undefined) &&
    (typeof s.confirmCloseOtherTabs === 'boolean' || s.confirmCloseOtherTabs === undefined) &&
    (typeof s.searchBarButtonGap === 'number' || s.searchBarButtonGap === undefined) &&
    (typeof s.searchBarScopeGap === 'number' || s.searchBarScopeGap === undefined) &&
    (typeof s.searchBarPaddingX === 'number' || s.searchBarPaddingX === undefined) &&
    (typeof s.searchBarPaddingY === 'number' || s.searchBarPaddingY === undefined) &&
    (typeof s.searchBarInnerGap === 'number' || s.searchBarInnerGap === undefined) &&
    (typeof s.searchBarMinWidth === 'number' || s.searchBarMinWidth === undefined) &&
    (typeof s.searchBarFontSize === 'number' || s.searchBarFontSize === undefined) &&
    (typeof s.searchBarIconSize === 'number' || s.searchBarIconSize === undefined) &&
    (typeof s.groupTabGap === 'number' || s.groupTabGap === undefined) &&
    (typeof s.groupHeaderPaddingTop === 'number' || s.groupHeaderPaddingTop === undefined) &&
    (typeof s.groupHeaderPaddingBottom === 'number' || s.groupHeaderPaddingBottom === undefined) &&
    (typeof s.groupHeaderPaddingLeft === 'number' || s.groupHeaderPaddingLeft === undefined) &&
    (typeof s.groupHeaderPaddingRight === 'number' || s.groupHeaderPaddingRight === undefined) &&
    (typeof s.groupHeaderGap === 'number' || s.groupHeaderGap === undefined) &&
    (typeof s.groupBorderWidth === 'number' || s.groupBorderWidth === undefined) &&
    (typeof s.tabPaddingTop === 'number' || s.tabPaddingTop === undefined) &&
    (typeof s.tabPaddingBottom === 'number' || s.tabPaddingBottom === undefined) &&
    (typeof s.tabPaddingLeft === 'number' || s.tabPaddingLeft === undefined) &&
    (typeof s.tabPaddingRight === 'number' || s.tabPaddingRight === undefined) &&
    (typeof s.tabActionButtonGap === 'number' || s.tabActionButtonGap === undefined) &&
    (typeof s.tabFaviconDisplaySize === 'number' || s.tabFaviconDisplaySize === undefined) &&
    (typeof s.activeIndicatorWidth === 'number' || s.activeIndicatorWidth === undefined) &&
    (typeof s.activeIndicatorHeight === 'number' || s.activeIndicatorHeight === undefined) &&
    (typeof s.tabIndicatorIconSize === 'number' || s.tabIndicatorIconSize === undefined) &&
    (typeof s.tabBorderWidth === 'number' || s.tabBorderWidth === undefined) &&
    (typeof s.contextMenuItemPaddingX === 'number' || s.contextMenuItemPaddingX === undefined) &&
    (typeof s.contextMenuItemPaddingY === 'number' || s.contextMenuItemPaddingY === undefined) &&
    (typeof s.contextMenuItemFontSize === 'number' || s.contextMenuItemFontSize === undefined) &&
    (typeof s.contextMenuItemGap === 'number' || s.contextMenuItemGap === undefined) &&
    (typeof s.dialogPadding === 'number' || s.dialogPadding === undefined) &&
    (typeof s.dropzonePadding === 'number' || s.dropzonePadding === undefined) &&
    (typeof s.emptyStatePadding === 'number' || s.emptyStatePadding === undefined)
  );
};

const sanitizeVaultIndicatorSettings = (settings: AppearanceSettings): AppearanceSettings => ({
  ...settings,
  vaultIndicatorStyle: isVaultIndicatorStyle(settings.vaultIndicatorStyle) ? settings.vaultIndicatorStyle : 'icon',
  vaultIndicatorColor: sanitizeVaultIndicatorColor(settings.vaultIndicatorColor),
  vaultIndicatorBorderWidth: sanitizeVaultIndicatorBorderWidth(settings.vaultIndicatorBorderWidth),
});

export const mergeAppearanceSettings = (settings: unknown): AppearanceSettings => {
  if (isAppearanceSettings(settings)) {
    const merged = { ...defaultAppearanceSettings, ...settings };

    // Migrate legacy panel header padding to granular settings
    const s = settings as Partial<AppearanceSettings>;
    if (s.panelHeaderPaddingY !== undefined && s.panelHeaderPaddingTop === undefined) {
      merged.panelHeaderPaddingTop = s.panelHeaderPaddingY;
      merged.panelHeaderPaddingBottom = s.panelHeaderPaddingY;
    }
    if (s.panelHeaderPaddingX !== undefined && s.panelHeaderPaddingLeft === undefined) {
      merged.panelHeaderPaddingLeft = s.panelHeaderPaddingX;
      merged.panelHeaderPaddingRight = s.panelHeaderPaddingX;
    }

    return sanitizeVaultIndicatorSettings(merged);
  }

  if (settings && typeof settings === 'object') {
    const s = settings as Partial<AppearanceSettings>;
    if (s.themeElements && typeof s.themeElements.accent === 'boolean') {
      const migratedAccent: AccentMode = s.themeElements.accent
        ? (s.accentColor ? 'custom' : 'theme')
        : 'none';
      return sanitizeVaultIndicatorSettings({
        ...defaultAppearanceSettings,
        ...s,
        themeElements: {
          ...s.themeElements,
          accent: migratedAccent
        }
      });
    }

    // Migrate legacy panel header padding to granular settings
    const merged = { ...defaultAppearanceSettings, ...s };
    if (s.panelHeaderPaddingY !== undefined && s.panelHeaderPaddingTop === undefined) {
      merged.panelHeaderPaddingTop = s.panelHeaderPaddingY;
      merged.panelHeaderPaddingBottom = s.panelHeaderPaddingY;
    }
    if (s.panelHeaderPaddingX !== undefined && s.panelHeaderPaddingLeft === undefined) {
      merged.panelHeaderPaddingLeft = s.panelHeaderPaddingX;
      merged.panelHeaderPaddingRight = s.panelHeaderPaddingX;
    }
    return sanitizeVaultIndicatorSettings(merged);
  }

  return defaultAppearanceSettings;
};

// Tactical Item Discovery
export const findItemInList = <T extends LiveItem | VaultItem>(
  list: T[],
  id: UniqueIdentifier
): { item: T | Tab; containerId: UniqueIdentifier | 'root'; index: number } | null => {
  const idStr = String(id);

  // Check root level first
  const rootIndex = list.findIndex(i => i && String(i.id) === idStr);
  if (rootIndex !== -1) {
    return { item: list[rootIndex], containerId: 'root' as const, index: rootIndex };
  }

  // Check nested levels (tabs inside groups)
  for (const entry of list) {
    if (entry && 'tabs' in entry && Array.isArray(entry.tabs)) {
      const tabs = entry.tabs as Tab[];
      const tabIndex = tabs.findIndex((t: Tab) => String(t.id) === idStr);
      if (tabIndex !== -1) {
        return { item: tabs[tabIndex], containerId: (entry as T).id, index: tabIndex };
      }
    }
  }
  return null;
};

export const cloneWithDeepGroups = <T extends LiveItem | VaultItem>(list: T[]): T[] => {
  return list.map(item => {
    if (item && 'tabs' in item) {
      return { ...item, tabs: [...(item.tabs || [])] } as T;
    }
    return item;
  });
};

const DEFAULT_SIDEBAR_TOGGLE_HOTKEY: HotkeyBinding = {
  code: 'Space',
  ctrl: true,
  meta: true,
  alt: false,
  shift: true
};

const DEFAULT_MANAGER_PAGE_HOTKEY: HotkeyBinding = {
  code: 'KeyM',
  ctrl: true,
  meta: true,
  alt: false,
  shift: true
};

// Default appearance settings for reset functionality
export const defaultAppearanceSettings: AppearanceSettings = {
  theme: 'system',
  themeElements: {
    background: true,
    panels: true,
    text: true,
    accent: 'theme'
  },
  uiScale: 1,
  settingsScale: 1,
  tabDensity: 'normal',
  animationIntensity: 'full',
  showFavicons: true,
  showAudioIndicators: 'both',
  vaultIndicatorStyle: 'icon',
  unsaveSavedTabs: true,
  contextMenuSaveLink: true,
  contextMenuUnsaveLink: true,
  vaultIndicatorColor: VAULT_INDICATOR_COLOR_DEFAULT,
  vaultIndicatorBorderWidth: VAULT_INDICATOR_BORDER_WIDTH_DEFAULT,
  showFrozenIndicators: true,
  showActiveIndicator: true,
  showTabCount: true,
  showPanelName: true,
  showPanelIcon: true,
  accentColor: '',
  borderRadius: 'medium',
  compactGroupHeaders: false,
  buttonSize: 'medium',
  iconPack: 'gx',
  customFontFamily: undefined,
  dragOpacity: DEFAULT_DRAG_OPACITY,
  dropAnimationDuration: DROP_ANIMATION_DURATION_DEFAULT_MS,
  loadingSpinnerStyle: 'pulse',
  menuPosition: 'left',
  vaultSyncEnabled: true,
  faviconSource: 'google',
  faviconFallback: 'duckduckgo',
  faviconSize: '32',
  sortGroupsByCount: true,
  sortVaultGroupsByCount: true,
  tabElementOrder: 'favicon-indicators-title',
  tabGap: TAB_GAP_DEFAULT,
  tabIndicatorGap: TAB_INDICATOR_GAP_DEFAULT,
  tabFaviconMarginLeft: TAB_FAVICON_MARGIN_LEFT_DEFAULT,
  tabFaviconMarginRight: TAB_FAVICON_MARGIN_RIGHT_DEFAULT,
  customButtonHoverSize: false,
  buttonHoverPaddingPx: 8,
  autoPinTabManager: true,
  focusExistingTab: true,
  searchDebounce: SEARCH_DEBOUNCE_MS,
  searchBarButtonGap: SEARCH_BAR_BUTTON_GAP_DEFAULT,
  searchBarScopeGap: SEARCH_BAR_SCOPE_GAP_DEFAULT,
  searchBarPaddingX: SEARCH_BAR_PADDING_X_DEFAULT,
  searchBarPaddingY: SEARCH_BAR_PADDING_Y_DEFAULT,
  searchBarInnerGap: SEARCH_BAR_INNER_GAP_DEFAULT,
  searchBarMinWidth: SEARCH_BAR_MIN_WIDTH_DEFAULT,
  searchBarFontSize: SEARCH_BAR_FONT_SIZE_DEFAULT,
  searchBarIconSize: SEARCH_BAR_ICON_SIZE_DEFAULT,
  groupTabGap: GROUP_TAB_GAP_DEFAULT,
  groupHeaderGap: GROUP_HEADER_GAP_DEFAULT,
  groupBorderWidth: GROUP_BORDER_WIDTH_DEFAULT,
  tabActionButtonGap: TAB_ACTION_BUTTON_GAP_DEFAULT,
  tabFaviconDisplaySize: TAB_FAVICON_DISPLAY_SIZE_DEFAULT,
  activeIndicatorWidth: ACTIVE_INDICATOR_WIDTH_DEFAULT,
  activeIndicatorHeight: ACTIVE_INDICATOR_HEIGHT_DEFAULT,
  tabIndicatorIconSize: TAB_INDICATOR_ICON_SIZE_DEFAULT,
  tabBorderWidth: TAB_BORDER_WIDTH_DEFAULT,
  contextMenuItemPaddingX: CONTEXT_MENU_ITEM_PADDING_X_DEFAULT,
  contextMenuItemPaddingY: CONTEXT_MENU_ITEM_PADDING_Y_DEFAULT,
  contextMenuItemFontSize: CONTEXT_MENU_ITEM_FONT_SIZE_DEFAULT,
  contextMenuItemGap: CONTEXT_MENU_ITEM_GAP_DEFAULT,
  dialogPadding: DIALOG_PADDING_DEFAULT,
  dropzonePadding: DROPZONE_PADDING_DEFAULT,
  emptyStatePadding: EMPTY_STATE_PADDING_DEFAULT,
  toolbarClickAction: 'toggle-sidebar',
  sidebarLayoutMode: SIDEBAR_DEFAULT_LAYOUT_MODE,
  sidebarDockSide: SIDEBAR_DEFAULT_DOCK_SIDE,
  sidebarWidthPx: SIDEBAR_DEFAULT_WIDTH,
  sidebarWidthMaxPct: SIDEBAR_MAX_WIDTH_PCT_DEFAULT,
  sidebarToggleHotkey: DEFAULT_SIDEBAR_TOGGLE_HOTKEY,
  managerPageHotkey: DEFAULT_MANAGER_PAGE_HOTKEY,
  sidebarPanelPadding: SIDEBAR_PANEL_PADDING_DEFAULT,
  managerPanelPadding: MANAGER_PANEL_PADDING_DEFAULT,
  showIslandManagerIcon: true,
  showIslandManagerTitle: true,
  moveSettingsButtonDown: false,
  // Sidebar Header Spacing
  sidebarHeaderPadding: SIDEBAR_HEADER_PADDING_DEFAULT,
  sidebarRowGap: SIDEBAR_ROW_GAP_DEFAULT,
  sidebarButtonGap: SIDEBAR_BUTTON_GAP_DEFAULT,
  sidebarButtonPaddingY: SIDEBAR_BUTTON_PADDING_Y_DEFAULT,
  sidebarButtonIconSize: SIDEBAR_BUTTON_ICON_SIZE_DEFAULT,
  // Panel Header Spacing (legacy)
  panelHeaderPaddingY: PANEL_HEADER_PADDING_Y_DEFAULT,
  panelHeaderPaddingX: PANEL_HEADER_PADDING_X_DEFAULT,
  // Granular panel header padding
  panelHeaderPaddingTop: PANEL_HEADER_PADDING_TOP_DEFAULT,
  panelHeaderPaddingBottom: PANEL_HEADER_PADDING_BOTTOM_DEFAULT,
  panelHeaderPaddingLeft: PANEL_HEADER_PADDING_LEFT_DEFAULT,
  panelHeaderPaddingRight: PANEL_HEADER_PADDING_RIGHT_DEFAULT,
  panelHeaderIconTitleGap: PANEL_HEADER_ICON_TITLE_GAP_DEFAULT,
  panelHeaderTitleActionGap: PANEL_HEADER_TITLE_ACTION_GAP_DEFAULT,
  panelHeaderActionGap: PANEL_HEADER_ACTION_GAP_DEFAULT,
  collapseExpandLayout: 'vertical',
  // Panel List Spacing
  panelListGap: PANEL_LIST_GAP_DEFAULT,
  panelListPaddingTop: PANEL_LIST_PADDING_TOP_DEFAULT,
  panelListPaddingBottom: PANEL_LIST_PADDING_BOTTOM_DEFAULT,
  panelListPaddingX: PANEL_LIST_PADDING_X_DEFAULT,
  groupTabPaddingX: GROUP_TAB_PADDING_X_DEFAULT,
  groupTabPaddingTop: GROUP_TAB_PADDING_TOP_DEFAULT,
  groupTabPaddingBottom: GROUP_TAB_PADDING_BOTTOM_DEFAULT,
  // Settings Panel Spacing
  settingsHeaderPadding: SETTINGS_HEADER_PADDING_DEFAULT,
  settingsTabsPadding: SETTINGS_TABS_PADDING_DEFAULT,
  settingsTabGap: SETTINGS_TAB_GAP_DEFAULT,
  settingsContentPadding: SETTINGS_CONTENT_PADDING_DEFAULT,
  settingsSectionGap: SETTINGS_SECTION_GAP_DEFAULT,
  settingsBackgroundBlur: 0,
  settingsBackgroundOpacity: 0,
  debugMode: false,
  showDebugOverlays: false,
  disableProximityGap: false,
  restorePinnedState: DEFAULT_RESTORE_PINNED_STATE,
  restoreMutedState: DEFAULT_RESTORE_MUTED_STATE,
  restoreFrozenState: DEFAULT_RESTORE_FROZEN_STATE,
  skipPinnedTabsOnBulkActions: true,
  skipActiveTabOnFreeze: true,
  confirmCloseOtherTabs: true,
};

export type SyncState = Partial<{
  appearanceSettings: AppearanceSettings;
  dividerPosition: number;
  showVault: boolean;
  settingsPanelWidth: number;
}>;

let pendingRetryTimer: ReturnType<typeof setTimeout> | null = null;
let latestSyncPayload: SyncState | null = null;
let syncGeneration = 0;

const clearPendingRetry = () => {
  if (pendingRetryTimer) {
    clearTimeout(pendingRetryTimer);
    pendingRetryTimer = null;
  }
};

export const performSync = async (settings: SyncState, retryCount = 0) => {
  clearPendingRetry();
  const generation = ++syncGeneration;

  // A new call cancels a pending retry. Keep the pending keys so disjoint
  // updates are not lost, then apply the new keys on top.
  const payload: SyncState = retryCount === 0 && latestSyncPayload
    ? { ...latestSyncPayload, ...settings }
    : settings;
  latestSyncPayload = payload;

  try {
    await storageService.setSync(payload);
    // Only the newest write owns the pending state. An older success must not
    // clear a newer failed write's payload.
    if (generation === syncGeneration) {
      latestSyncPayload = null;
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const isQuotaError = message.includes('QUOTA_EXCEEDED');
    const isThrottled = message.includes('MAX_WRITE_OPERATIONS') || message.includes('throttled');

    logger.error('SyncSettings', `Failed to sync settings (attempt ${retryCount + 1}):`, error);

    // A stale failed write must not schedule a retry or replace newer state.
    if (generation !== syncGeneration) {
      return;
    }

    if (retryCount < MAX_SYNC_RETRIES && (isQuotaError || isThrottled)) {
      const delay = INITIAL_SYNC_BACKOFF * Math.pow(2, retryCount);
      pendingRetryTimer = setTimeout(() => {
        pendingRetryTimer = null;
        if (latestSyncPayload) {
          void performSync(latestSyncPayload, retryCount + 1);
        }
      }, delay);
    }
  }
};

export const syncSettings = debounce((settings: SyncState) => {
  performSync(settings);
}, SYNC_SETTINGS_DEBOUNCE_MS);

// Local-only UI settings (not synced across devices)
export type LocalSettingsState = Partial<{
  dividerPosition: number;
  showVault: boolean;
  settingsPanelWidth: number;
}>;

export const performLocalSync = async (settings: LocalSettingsState) => {
  try {
    const current = await storageService.getLocal([LOCAL_UI_SETTINGS_KEY]);
    const existing = (current[LOCAL_UI_SETTINGS_KEY] as LocalSettingsState) || {};
    const merged = { ...existing, ...settings };
    await storageService.setLocal({ [LOCAL_UI_SETTINGS_KEY]: merged });
  } catch (error: unknown) {
    logger.error('LocalSyncSettings', 'Failed to save local settings:', error);
  }
};

export const syncLocalSettings = debounce((settings: LocalSettingsState) => {
  performLocalSync(settings);
}, SYNC_SETTINGS_DEBOUNCE_MS);

