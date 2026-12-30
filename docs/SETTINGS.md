# Settings

All user settings live in one object: `appearanceSettings`. The object includes `vaultSyncEnabled` and syncs with `chrome.storage.sync`. Local UI state is stored separately: `dividerPosition`, `showVault`, and `settingsPanelWidth` are local keys in `ui_settings_local` (`LOCAL_UI_SETTINGS_KEY`).

The types are in `src/types/index.ts` (`AppearanceSettings`). The defaults, migrations, and validation are in `src/store/utils.ts` (`defaultAppearanceSettings`, `sanitizeAppearanceSettings`, `mergeAppearanceSettings`). The Settings screen is the source of truth for what a user can change. Each tab builds its own search index in `SETTING_SECTIONS`. Hidden controls and legacy stored fields are listed in [settings-backlog.md](./settings-backlog.md).

## Settings tabs

### Appearance (`AppearanceTab.tsx`)

- **Color Themes** — `theme`: `system` (System Default), `dark` (Dark Mode), `dark-pro` (Dark Pro), `light` (Light Mode), `ocean`, `forest`, `sunset`, `dracula`, `nord`, `monokai`, `solarized-light`, `solarized-dark`, `midnight`, `cyberpunk`, `coffee`. System Default checks the OS color scheme when settings are applied.
- **Accent Color** — `themeElements.accent` (`custom`, `theme`, `none`) and `accentColor` (used when Custom Color is active).
  - Theme Default uses the active theme primary color.
  - Custom Color shows the color palette and sets `accentColor`.
  - None removes the inline `--gx-accent` value. The style sheet fallback then shows: `#7f22fe` from the dark root and `#ef4444` in light mode (`src/index.css`).
- **Themed Elements** — each toggle decides whether the active theme variable is applied or the fallback theme value is used:
  - Backgrounds → `themeElements.background` controls `--base-dark`.
  - Panels & Sidebars → `themeElements.panels` controls `--base-gray`.
  - Text → `themeElements.text` controls `--base-text`.
  - Borders → `themeElements.borders` controls `--base-border` (default on).
  - Accent → `themeElements.accent` controls `--gx-accent` in the Accent Color section.
- **Animations** — `animationIntensity`: `full` (Full Animations), `subtle` (Subtle Effects), `off` (Animations Off).
  - `full` leaves `data-animation-intensity` unset on the root element.
  - `subtle` sets `data-animation-intensity="subtle"`. CSS shortens animation durations to 200 ms and transition durations to 120 ms (`src/index.css`).
  - `off` sets `data-animation-intensity="off"`. CSS disables animations, transitions, and smooth scrolling.
  - Panel cleanup delays also follow the setting: 500 ms for `full`, 200 ms for `subtle`, 0 ms for `off` (`LivePanel.tsx`, `VaultPanel.tsx`).
- **Border Radius** — `borderRadius` (`none`, `small`, `medium`, `large`, `full`).

### Layout (`LayoutTab.tsx`)

- **UI Scale** — `uiScale`, `settingsScale`.
- **Tab Density** — `tabDensity` (`minified`, `compact`, `normal`, `spacious`).
- **Tab Spacing** — `tabGap`, `tabIndicatorGap`, `tabFaviconMarginLeft`, `tabFaviconMarginRight`, `tabPaddingTop`, `tabPaddingBottom`, `tabPaddingLeft`, `tabPaddingRight`, `tabActionButtonGap`, `tabFaviconDisplaySize`, `activeIndicatorWidth`, `activeIndicatorHeight`, `tabIndicatorIconSize`, `tabBorderWidth`.
- **Buttons** — `buttonSize`, `customButtonHoverSize`, `buttonHoverPaddingPx`.
- **Sidebar Spacing** — `sidebarHeaderPadding`, `sidebarRowGap`, `sidebarButtonGap`, `sidebarButtonPaddingY`, `sidebarButtonIconSize`.
- **Panel Layout** — `compactGroupHeaders`, `showPanelName`, `showPanelIcon`, `collapseExpandLayout`.
- **Panel Spacing** — `panelHeaderPaddingTop`, `panelHeaderPaddingBottom`, `panelHeaderPaddingLeft`, `panelHeaderPaddingRight`, `panelHeaderIconTitleGap`, `panelHeaderTitleActionGap`, `panelHeaderActionGap`, `panelListGap`, `panelListPaddingTop`, `panelListPaddingBottom`, `panelListPaddingX`, `groupTabPaddingX`, `groupTabPaddingTop`, `groupTabPaddingBottom`, `groupHeaderPaddingTop`, `groupHeaderPaddingBottom`, `groupHeaderPaddingLeft`, `groupHeaderPaddingRight`, `groupHeaderGap`, `groupBorderWidth`, `dropzonePadding`, `emptyStatePadding`.
- **Search Bar** — `searchBarButtonGap`, `searchBarScopeGap`, `searchBarPaddingX`, `searchBarPaddingY`, `searchBarInnerGap`, `searchBarMinWidth`, `searchBarFontSize`, `searchBarIconSize`.
- **Menus & Dialogs** — `contextMenuItemPaddingX`, `contextMenuItemPaddingY`, `contextMenuItemFontSize`, `contextMenuItemGap`, `dialogPadding`.
- **Settings Spacing** — `settingsHeaderPadding`, `settingsTabsPadding`, `settingsTabGap`, `settingsContentPadding`, `settingsSectionGap`.

### Indicators (`IndicatorsTab.tsx`)

- **Favicons** — `showFavicons`, `faviconSource` (Google, Google HD, DuckDuckGo, Icon Horse, Chrome), `faviconFallback` (same sources plus None), `faviconSize` (16, 32, 64, 128).
- **Active Tab** — `showActiveIndicator`. The UI label is "Show Active Glow"; the setting controls the active tab indicator bar. Indicator width and height are in Layout → Tab Spacing.
- **Audio Indicators** — `showAudioIndicators` (`off`, `playing`, `muted`, `both`).
- **Frozen Tabs** — `showFrozenIndicators` ("Show Frozen Status"). The snowflake icon size (`tabIndicatorIconSize`) is in Layout → Tab Spacing.
- **Vault Tabs** — `vaultIndicatorStyle` (`off`, `icon`, `dot`, `border`), `unsaveSavedTabs` ("Unsave Button for Saved Tabs"), `vaultIndicatorColor` (shown when the style is not off), `vaultIndicatorBorderWidth` (shown for the border style).
- **Tab Count** — `showTabCount`.

### Behavior (`BehaviorTab.tsx`)

- **Drag & Drop** — `dragOpacity`, `dropAnimationDuration`.
- **Tab Manager** — `autoPinTabManager`, `focusExistingTab`, and Configure Shortcut. Configure Shortcut copies `chrome://extensions/shortcuts` so you can change the Chrome command `toggle-island-manager` (default `Ctrl+Shift+M`, or `Command+Shift+M` on Mac).
- **Tab Actions** — `skipPinnedTabsOnBulkActions`, `skipActiveTabOnFreeze`, `confirmCloseOtherTabs`.
- **Search** — `searchDebounce`.
- **Sort Groups** — `sortGroupsByCount`, `sortVaultGroupsByCount`.
- **Tab Layout** — `tabElementOrder`.
- **Sidebar Actions** — `toolbarClickAction`, `sidebarToggleHotkey`, `managerPageHotkey`.
  - `sidebarToggleHotkey` default is `Primary+Shift+Space` (`Ctrl+Shift+Space`, or `Command+Shift+Space` on Mac).
  - `managerPageHotkey` default is `Alt+Shift+M` (`Option+Shift+M` on Mac). Old stored copies of the previous default migrate once using `hotkeyDefaultsVersion`.
  - Custom hotkeys work only on pages where the content script runs. The Chrome command `toggle-island-manager` is a browser-level shortcut and is set at `chrome://extensions/shortcuts`.

### Vault (`VaultSettings.tsx`)

- **Cloud Sync** — `vaultSyncEnabled`. Storage used is read from `quotaService`. Reset to Defaults resets non-sync settings and calls `setVaultSyncEnabled` only when the current sync value differs from the default. A failure shows a warning toast. Cloud Sync can also be turned off automatically when sync recovery fails.
- **Restoration** — `restorePinnedState`, `restoreMutedState`, `restoreFrozenState` ("Keep Frozen State in Vault", off by default). These three settings also apply to window import in the Transfer dialog; the Transfer dialog has no separate controls for them.
  - When "Keep Frozen State in Vault" is on, frozen live tabs keep `wasFrozen` in the vault, vault tabs show the snowflake when "Show Frozen Status" is also on, and restore discards them.
  - When it is off, saving and importing to the vault does not store `wasFrozen`, the vault FREEZE/UNFREEZE menu item is hidden, and turning the setting off asks for confirmation and removes `wasFrozen` from all vault tabs.
  - `.tabmanager.json` exports and imports still use `discarded`.
- **Context Menu** — `contextMenuSaveLink`, `contextMenuUnsaveLink`.

### Advanced (`AdvancedTab.tsx`)

- **Header** — `showIslandManagerIcon`, `showIslandManagerTitle`, `moveSettingsButtonDown`.
- **Background Effects** — `settingsBackgroundBlur`, `settingsBackgroundOpacity`.
- **Developer** — `debugMode` ("Enable Debug Logs"), `showDebugOverlays`.

## Storage notes

- **Debug mode** — turn on **Advanced → Developer → Enable Debug Logs** to show `logger.debug` output in the console. `info`, `warn`, and `error` messages are always logged; `debug` messages are hidden until the setting is on.
- **Settings sync** — uses `storageService`. `syncSettings` retries up to 3 times (`MAX_SYNC_RETRIES = 3`) on quota or throttle errors, with exponential backoff starting at 1000 ms.
- **Load cleanup** — loading and sync updates validate every field with `sanitizeAppearanceSettings`. Invalid values are replaced with defaults, the cleaned settings are saved, and one toast (`HistoryToast`) lists the fields that were fixed. Normal legacy migrations (for example missing `borders` or old padding fields) fill defaults silently and do not show a toast.
- **Legacy fields** — stay in the type for stored data and are marked `@deprecated` where noted in `src/types/index.ts`. Examples: `sidebarPanelPadding`, `managerPanelPadding`, `panelHeaderPaddingX`, `panelHeaderPaddingY`, `groupTabGap`, `disableProximityGap`, `menuPosition`, `customFontFamily`. Hidden controls from WP 01 (`iconPack`, `loadingSpinnerStyle`, `sidebarLayoutMode`, `sidebarDockSide`, `sidebarWidthPx`, `sidebarWidthMaxPct`) are also kept for stored data. See [settings-backlog.md](./settings-backlog.md).
- **Vault data** — has its own storage path. See `src/services/vaultService.ts`.
