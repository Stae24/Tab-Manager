# Settings

All settings live in one object: `appearanceSettings`. The extension syncs it with `chrome.storage.sync`. Other stored values are `dividerPosition`, `showVault`, and `settingsPanelWidth`.

The types are in `src/types/index.ts` (`AppearanceSettings`). The defaults are in `src/store/utils.ts` (`defaultAppearanceSettings`). The Settings screen is the source of truth for what a user can change. Each tab builds its own search index in `SETTING_SECTIONS`.

## Settings tabs

### Appearance (`AppearanceTab.tsx`)

- **Color Themes** — `theme` (system, dark, dark-pro, light, and named themes).
- **Accent Color** — `accentColor`, `themeElements.accent`.
- **Themed Elements** — `themeElements.background`, `panels`, `text`.
- **Animations** — `animationIntensity` (full, subtle, off).
- **Border Radius** — `borderRadius` (none, small, medium, large).
- **Icon Pack** — `iconPack`.
- **Loading Spinner** — `loadingSpinnerStyle`.

### Layout (`LayoutTab.tsx`)

- **UI Scale** — `uiScale`, `settingsScale`.
- **Tab Density** — `tabDensity` (minified, compact, normal, spacious).
- **Tab Spacing** — `tabGap`, `tabIndicatorGap`, `tabFaviconMarginLeft`, `tabFaviconMarginRight`, `tabFaviconDisplaySize`, `tabPadding*`, `tabBorderWidth`, `tabElementOrder`.
- **Buttons** — `buttonSize`, `customButtonHoverSize`, `buttonHoverPaddingPx`, `tabActionButtonGap`.
- **Sidebar** — `sidebarLayoutMode` (overlay, push), `sidebarDockSide` (left, right), `sidebarWidthPx`, `sidebarWidthMaxPct`, `sidebarToggleHotkey`, `toolbarClickAction`.
- **Sidebar Spacing** — `sidebarHeaderPadding`, `sidebarRowGap`, `sidebarButtonGap`, `sidebarButtonPaddingY`, `sidebarButtonIconSize`.
- **Panel Layout** — `compactGroupHeaders`, `collapseExpandLayout`.
- **Panel Spacing** — `panelHeaderPadding*`, `panelHeader*Gap`, `panelListGap`, `panelListPaddingTop`, `panelListPaddingBottom`, `panelListPaddingX`, `groupTabPadding*`, `groupHeaderGap`, `groupBorderWidth`, `dropzonePadding`, `emptyStatePadding`.
- **Search Bar** — `searchBar*`, `searchDebounce`.
- **Menus & Dialogs** — `menuPosition`, `contextMenuItem*`, `dialogPadding`.
- **Settings Spacing** — `settings*` padding and gap values.

### Indicators (`IndicatorsTab.tsx`)

- **Favicons** — `showFavicons`, `faviconSource`, `faviconFallback`, `faviconSize`.
- **Active Tab** — `showActiveIndicator`, `activeIndicatorWidth`, `activeIndicatorHeight`.
- **Audio Indicators** — `showAudioIndicators` (both, icon, text).
- **Frozen Tabs** — `showFrozenIndicators`, `tabIndicatorIconSize`.
- **Vault Tabs** — `vaultIndicatorStyle`, `vaultIndicatorColor`, `vaultIndicatorBorderWidth`, `unsaveSavedTabs`.
- **Tab Count** — `showTabCount`, `showPanelName`, `showPanelIcon`.

### Behavior (`BehaviorTab.tsx`)

- **Drag & Drop** — `dragOpacity`, `dropAnimationDuration`.
- **Tab Manager** — `autoPinTabManager`, `focusExistingTab`, `managerPageHotkey`.
- **Tab Actions** — `skipPinnedTabsOnBulkActions`, `skipActiveTabOnFreeze`, `confirmCloseOtherTabs`.
- **Search** — `searchDebounce`.
- **Sort Groups** — `sortGroupsByCount`, `sortVaultGroupsByCount`.
- **Tab Layout** — `tabElementOrder` and tab spacing links.
- **Sidebar Actions** — toolbar click action and sidebar controls.

### Vault (`VaultSettings.tsx`)

- **Cloud Sync** — `vaultSyncEnabled`. Shows storage used from `quotaService`.
- **Restoration** — `restorePinnedState`, `restoreMutedState`, `restoreFrozenState` (shown as "Keep Frozen State in Vault", off by default). When on, frozen live tabs keep `wasFrozen` in the vault, vault tabs show the snowflake when "Show Frozen Status" is also on, and restore discards them. When off, saving and importing to the vault does not store `wasFrozen`, the vault FREEZE/UNFREEZE menu item is hidden, and turning the setting off asks for confirmation and removes `wasFrozen` from all vault tabs. `.tabmanager.json` exports and imports still use `discarded`.
- **Context Menu** — `contextMenuSaveLink`, `contextMenuUnsaveLink`.

### Advanced (`AdvancedTab.tsx`)

- **Header** — `showIslandManagerIcon`, `showIslandManagerTitle`, `moveSettingsButtonDown`.
- **Background Effects** — `settingsBackgroundBlur`, `settingsBackgroundOpacity`.
- **Developer** — `debugMode`, `showDebugOverlays`, `disableProximityGap`.

## Storage notes

- **Debug mode** — turn on **Advanced → Developer → Debug mode** to enable `logger.debug` output in the console. `info`, `warn`, and `error` messages are always logged; `debug` messages are hidden until the setting is on.
- Settings sync uses `storageService` and retries one time on quota or throttle errors.
- Legacy fields stay in the type for stored data. They are marked `@deprecated` in `src/types/index.ts`. Examples: `sidebarPanelPadding`, `managerPanelPadding`, `panelHeaderPaddingX`, `panelHeaderPaddingY`.
- Vault data has its own storage path. See `src/services/vaultService.ts`.
