# WP 05 — Update Settings Docs

**Status:** Done (2026-12-30); archived (2026-12-30).
**Date:** 2026-12-29
**Main doc:** [README.md](./README.md)
**Depends on:** WP 01, 02, 03, 04 (docs must describe the final code).

## Goal

Rewrite `docs/SETTINGS.md` so it matches the code after the settings rework. Update only the current doc. **Do not edit `docs/old/SETTINGS-legacy.md`** (decision #12 — leave the old doc alone).

## Source of truth

Check each statement against the code, not only this list:

- Types and defaults: `src/types/index.ts`, `src/store/utils.ts` (`defaultAppearanceSettings`, validation, migrations).
- UI and search registries: `SETTING_SECTIONS` in each tab (`AppearanceTab.tsx`, `LayoutTab.tsx`, `IndicatorsTab.tsx`, `BehaviorTab.tsx`, `VaultSettings.tsx`, `AdvancedTab.tsx`).
- Runtime behavior: `useAppearanceSlice.ts`, `useVaultSlice.ts`, `TabCard.tsx`, `Island.tsx`, `LivePanel.tsx`, `VaultPanel.tsx`, `Sidebar.tsx`, `TransferDialog.tsx`, `contentScript.ts`, `index.css`, `public/manifest.json`, `constants.ts`.
- Hidden/legacy fields: see [settings-backlog.md](../../settings-backlog.md).

## Known drift to fix

### Top matter

- The opening paragraph currently says other stored values are `dividerPosition`, `showVault`, and `settingsPanelWidth`. Verify this against `storageKeys.ts` / `settingsService.ts` / `utils.ts`. Mention that hidden/dead stored fields are listed in `docs/settings-backlog.md` (or keep that link out if you prefer plain docs; do link the plan folder from a short note).
- State that `appearanceSettings` includes `vaultSyncEnabled` and is synced; local UI keys (`dividerPosition`, `showVault`, `settingsPanelWidth`) are stored locally.

### Appearance (`src/components/AppearanceTab.tsx`)

- **Color Themes**: list the actual theme modes from `ThemeMode` / `THEME_DEFINITIONS` (`system`, `dark`, `dark-pro`, `light`, `ocean`, `forest`, `sunset`, `dracula`, `nord`, `monokai`, `solarized-light`, `solarized-dark`, `midnight`, `cyberpunk`, `coffee`). Verify the names shown in the UI.
- **Accent Color**: explain `accentColor` and `themeElements.accent` (`custom`, `theme`, `none`). Document the None fallback: None removes the inline `--gx-accent`, so the style sheet fallback shows — `#7f22fe` in the dark root and `#ef4444` in light mode (`src/index.css`).
- **Themed Elements**: after WP 04, `background`, `panels`, `text`, `borders`, plus `accent` (in the Accent section). Explain each variable:
  - Backgrounds → `--base-dark`
  - Panels & Sidebars → `--base-gray`
  - Text → `--base-text`
  - Borders → `--base-border`
  - Accent → `--gx-accent`
- **Animations**: `animationIntensity` values `full`, `subtle`, `off`. Describe the WP 04 CSS behavior (subtle shortens CSS animations/transitions; off disables them) and the panel cleanup delays (500 / 200 / 0 ms).
- **Border Radius**: options are `none`, `small`, `medium`, `large`, `full` (docs currently omit `full`).
- **Icon Pack** and **Loading Spinner**: hidden by WP 01. Remove these bullets from the current doc (they are listed in `docs/settings-backlog.md` as hidden/unimplemented; optionally add one line: "Hidden settings and legacy fields are tracked in `docs/settings-backlog.md`.").

### Layout (`src/components/LayoutTab.tsx`)

- **UI Scale** — `uiScale`, `settingsScale` (verify).
- **Tab Density** — `tabDensity` (`minified`, `compact`, `normal`, `spacious`).
- **Tab Spacing** — verify the registry list. Include `activeIndicatorWidth`, `activeIndicatorHeight`, and `tabIndicatorIconSize` here (the current doc wrongly puts them under Indicators → Active Tab / Frozen Tabs). `tabElementOrder` is **not** here; it is Behavior → Tab Layout.
- **Buttons** — verify list (`buttonSize`, `customButtonHoverSize`, `buttonHoverPaddingPx`, `tabActionButtonGap`? Check the registry; `tabActionButtonGap` is in Tab Spacing).
- **Sidebar**: remove the dead controls (`sidebarLayoutMode`, `sidebarDockSide`, `sidebarWidthPx`, `sidebarWidthMaxPct`) — hidden by WP 01. The old Layout Sidebar section is gone. `sidebarToggleHotkey` and `toolbarClickAction` are **Behavior → Sidebar Actions**, not Layout Sidebar.
- **Sidebar Spacing** — `sidebarHeaderPadding`, `sidebarRowGap`, `sidebarButtonGap`, `sidebarButtonPaddingY`, `sidebarButtonIconSize` (verify).
- **Panel Layout** — include `compactGroupHeaders`, `collapseExpandLayout`, `showPanelName`, `showPanelIcon` (docs currently miss `showPanelName`/`showPanelIcon`).
- **Panel Spacing** — check the full registry list and naming (`groupTabPadding*` types, `groupHeaderPadding*` — verify exact fields; docs currently list `groupTabPadding*` and `groupHeaderGap` but check for missing `groupHeaderPaddingTop/Bottom/Left/Right`).
- **Search Bar** — list the actual spacing controls. Remove `searchDebounce` from this section; it belongs to Behavior → Search.
- **Menus & Dialogs** — remove `menuPosition` (legacy stored, no UI). List the actual controls (context menu item padding X/Y, font size, gap, and `dialogPadding`).
- **Settings Spacing** — verify list (`settingsHeaderPadding`, `settingsTabsPadding`, `settingsTabGap`, `settingsContentPadding`, `settingsSectionGap`).

### Indicators (`src/components/IndicatorsTab.tsx`)

- **Favicons** — `showFavicons`, `faviconSource`, `faviconFallback`, `faviconSize` (verify labels/options).
- **Active Tab** — only `showActiveIndicator`. Active indicator width/height and indicator icon size are in Layout → Tab Spacing. The UI label is currently "Show Active Glow" (tracked in `docs/settings-backlog.md` for rename); describe the setting accurately.
- **Audio Indicators** — `showAudioIndicators` options are `off`, `playing`, `muted`, `both` (docs currently say both/icon/text — wrong).
- **Frozen Tabs** — only `showFrozenIndicators` (the icon size is Layout → Tab Spacing).
- **Vault Tabs** — `vaultIndicatorStyle`, `vaultIndicatorColor`, `vaultIndicatorBorderWidth`, `unsaveSavedTabs` (verify; `unsaveSavedTabs` is shown under the style maybe; describe options).
- **Tab Count** — only `showTabCount` (`showPanelName`/`showPanelIcon` are Layout → Panel Layout).

### Behavior (`src/components/BehaviorTab.tsx`)

- **Drag & Drop** — `dragOpacity`, `dropAnimationDuration`.
- **Tab Manager** — `autoPinTabManager`, `focusExistingTab`, Configure Shortcut (Chrome command). `managerPageHotkey` is **not** here; it is under Sidebar Actions.
- **Tab Actions** — `skipPinnedTabsOnBulkActions`, `skipActiveTabOnFreeze`, `confirmCloseOtherTabs`.
- **Search** — `searchDebounce`.
- **Sort Groups** — `sortGroupsByCount`, `sortVaultGroupsByCount`.
- **Tab Layout** — `tabElementOrder`.
- **Sidebar Actions** — `toolbarClickAction`, `sidebarToggleHotkey`, `managerPageHotkey`.
- **Hotkeys after WP 03:** document both manager shortcuts — the custom manager hotkey default `Alt+Shift+M` (`Option+Shift+M` on Mac) in Behavior → Sidebar Actions, and the Chrome command `toggle-island-manager` default `Ctrl+Shift+M` / `Command+Shift+M` (change at `chrome://extensions/shortcuts`). Note the custom hotkey works only on pages where the content script runs; the Chrome command is a browser-level shortcut. Mention the sidebar toggle hotkey default `Primary+Shift+Space` if useful (verify format).

### Vault (`src/components/VaultSettings.tsx`)

- **Cloud Sync** — `vaultSyncEnabled`, storage usage from `quotaService`. Reset to Defaults now switches sync through `setVaultSyncEnabled` (WP 03).
- **Restoration** — `restorePinnedState`, `restoreMutedState`, `restoreFrozenState` ("Keep Frozen State in Vault", off by default). Verify the frozen behavior text against the code/tests. Add: these three settings also apply to window import in the Transfer dialog (Transfer has no separate controls for them). Decision #7: keep them on the Vault tab.
- **Context Menu** — `contextMenuSaveLink`, `contextMenuUnsaveLink`.

### Advanced (`src/components/AdvancedTab.tsx`)

- **Header** — `showIslandManagerIcon`, `showIslandManagerTitle`, `moveSettingsButtonDown`.
- **Background Effects** — `settingsBackgroundBlur`, `settingsBackgroundOpacity`.
- **Developer** — `debugMode`, `showDebugOverlays`. Remove `disableProximityGap` (deprecated, no UI, no consumer; tracked in backlog).

### Storage notes

- **Debug mode** — keep, verify exact wording (`Advanced → Developer → Enable Debug Logs` toggle label currently "Enable Debug Logs"; docs calls it "Debug mode" — align with the UI label or explain).
- **Settings sync retries** — docs says "retries one time". Actual retry constant is `MAX_SYNC_RETRIES = 3` (`src/constants.ts`). Check `syncSettings` in `src/store/utils.ts` and state the real retry behavior (for example "up to 3 retries on quota or throttle errors").
- **Legacy fields** — update the list/examples: `sidebarPanelPadding`, `managerPanelPadding`, `panelHeaderPaddingX`, `panelHeaderPaddingY`, `groupTabGap`, `disableProximityGap`, `menuPosition`, `customFontFamily`. Mention that the code keeps them for saved data and see `docs/settings-backlog.md`.
- **Load cleanup** — after WP 03, loading validates every field, replaces invalid values with defaults, saves cleaned settings, and shows a toast with what changed (`HistoryToast`). Add a short note.
- **Vault data** — keep the pointer to `src/services/vaultService.ts`.

## Outcome

- Rewrote `docs/SETTINGS.md` against the code after WP 01–04: storage model, all tabs and sections, exact option values, accent None fallback, borders, animation behavior and cleanup delays, hotkey defaults and Chrome command, restoration cross-use in Transfer, retry count, load cleanup toast, and legacy/hidden fields.
- Did not edit `docs/old/SETTINGS-legacy.md`.
- Updated plan statuses and the backlog. Markdown links checked by reading the files.

## Style rules

- Keep the existing style of `docs/SETTINGS.md`: sections per tab, bullet lists, backticked field names, short sentences.
- Use exact UI labels from the components so users can find controls by their labels.
- Link related docs where useful ([settings-backlog.md](../../settings-backlog.md), [README.md](./README.md)).
- Do not touch `docs/old/SETTINGS-legacy.md`.
- `docs/README.md` already links this plan folder. Update its row if the plan gets archived after completion.

## Done criteria

- Every bullet in `docs/SETTINGS.md` matches the code after WP 01–04.
- No dead or hidden controls are listed as current UI controls.
- Correct tab locations, options, retry count, hotkey description, restoration note, accent None fallback, borders, animation behavior, and validation toast.
- `docs/old/SETTINGS-legacy.md` is unchanged.
- If any code changed after docs were written, fix the doc, not the code (report a mismatch instead of silently changing behavior).
- No test/build needed for a docs-only edit, but check Markdown links and formatting.
