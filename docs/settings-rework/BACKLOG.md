# Settings Backlog — Hidden, Legacy, and Follow-up Settings

**Status:** Reference document. Not a work package.
**Date:** 2026-12-29
**Related:** [README.md](./README.md)

This document collects settings that do nothing, settings that are kept only for stored data, and other setting issues that need work later. Keep this list up to date when a setting is implemented or removed.

## Legend

- **Hidden (WP 01):** removed from the Settings UI and search now. Stored key, type, default, and validation stay.
- **Legacy stored:** field exists in `AppearanceSettings` for saved data. No UI. Do not show it again unless the feature is built.
- **Scheduled:** has an agreed fix in a work package in this folder.
- **Open:** needs a later decision or implementation.

## 1. Dead controls hidden in WP 01

These controls are shown today but no runtime code reads them. WP 01 hides them and removes their empty sections and search entries.

| Setting key | UI label | Location today | Why it does nothing | Later options | Key files |
|---|---|---|---|---|---|
| `iconPack` | Icon Style (section: Icon Pack) | Appearance tab | Stored, validated, defaulted, but no component uses it. Icons come directly from lucide-react. | Implement icon packs, or remove field, `IconPack` type, default, validation, constants, and tests. | `src/types/index.ts`, `src/store/utils.ts`, `src/components/AppearanceTab.tsx` |
| `loadingSpinnerStyle` | Spinner Animation (section: Loading Spinner) | Appearance tab | Stored and validated, but loading markup uses a fixed animation. No consumer. | Implement spinner styles, or remove field, `LoadingSpinnerStyle` type, default, validation, constants, and tests. | `src/types/index.ts`, `src/store/utils.ts`, `src/components/AppearanceTab.tsx` |
| `sidebarDockSide` | Dock Side (section: Sidebar) | Layout tab | No consumer. Sidebar placement is fixed by the extension layout. | Implement dock left/right, or remove field, `SidebarDockSide` type, default, validation, constants, and tests. | `src/types/index.ts`, `src/store/utils.ts`, `src/components/LayoutTab.tsx`, `src/constants.ts` |
| `sidebarLayoutMode` | Layout Mode (section: Sidebar) | Layout tab | No consumer. Overlay/push behavior is not implemented. | Implement overlay/push, or remove field, type, default, validation, constants, and tests. | Same as above |
| `sidebarWidthPx` | Sidebar Width (section: Sidebar) | Layout tab | No consumer. The sidebar is the Chrome side panel, whose width is controlled by the browser. | Implement resizable width if possible, or remove. If restored, fix the clamp bug below. | Same as above |
| `sidebarWidthMaxPct` | Max Width (section: Sidebar) | Layout tab | No consumer. Only used by the Layout tab clamp logic for `sidebarWidthPx`. | Implement with width, or remove. | Same as above |

**Empty sections hidden by WP 01:**

- Appearance → **Icon Pack** (control `icon-style`)
- Appearance → **Loading Spinner** (control `spinner-animation`)
- Layout → **Sidebar** (controls `dock-side`, `layout-mode`, `sidebar-width`, `max-width`)

Do not confuse Layout → **Sidebar** with **Sidebar Spacing** or Behavior → **Sidebar Actions**. Those stay.

**Latent bug to fix if sidebar width ever returns:** in `LayoutTab.tsx` (around the `sidebarWidthMaxPct` clamp effects) the new maximum is `floor(window.innerWidth * pct / 100)` and can be lower than `SIDEBAR_MIN_WIDTH`. The clamp must use `Math.max(SIDEBAR_MIN_WIDTH, ...)`.

## 2. Legacy stored fields (no UI)

Keep these for stored data compatibility. They are validated in `isAppearanceSettings` / merged in `mergeAppearanceSettings` (`src/store/utils.ts`). Do not show them in Settings unless the feature is built.

| Setting key | Status | Why it exists | Later options | Notes / files |
|---|---|---|---|---|
| `customFontFamily` | Legacy stored; never had UI in current code | Optional string in type and default only. No font picker and no consumer. | Implement a font picker, or remove the field and default. | `src/types/index.ts`, `src/store/utils.ts` |
| `groupTabGap` | Legacy stored, marked `@deprecated` | Old group tab gap. Comment says the gap now uses `tabGap`. Still has a default and validation. | Remove field, default, validation, and related tests; confirm no runtime reader. | `src/types/index.ts`, `src/store/utils.ts`, `src/store/__tests__/typeGuards.test.ts` |
| `menuPosition` | Legacy stored | Old menu alignment setting. Context menus now open at the pointer (`menuPosition` state in `TabCard.tsx` and `Island.tsx` is unrelated local state). | Remove field, `MenuPosition` type, default, validation. Docs reference is fixed in WP 05. | `src/types/index.ts`, `src/store/utils.ts`, `docs/SETTINGS.md` |
| `sidebarPanelPadding` | Legacy stored, marked `@deprecated` | Comment says use `panelListPaddingX` instead. No UI. No migration code copies the value. | Add migration to `panelListPaddingX` if desired, then remove field/default/validation. | `src/types/index.ts`, `src/store/utils.ts` |
| `managerPanelPadding` | Legacy stored, marked `@deprecated` | Comment says use `panelListPaddingX` instead. No UI. No migration code copies the value. | Same as `sidebarPanelPadding`. | Same |
| `panelHeaderPaddingX` | Legacy stored, marked `@deprecated` | Old horizontal panel header padding. `mergeAppearanceSettings` copies it to `panelHeaderPaddingLeft/Right` when the granular fields are missing. | Keep migration. Remove only if old stored data no longer matters; otherwise keep indefinitely. | `src/store/utils.ts` |
| `panelHeaderPaddingY` | Legacy stored, marked `@deprecated` | Old vertical panel header padding. Migration copies it to `panelHeaderPaddingTop/Bottom`. | Same as `panelHeaderPaddingX`. | `src/store/utils.ts` |
| `disableProximityGap` | Legacy stored, marked `@deprecated` | Comment says the proximity gap was replaced by a stable-layout drop indicator. No UI and no consumer. Docs listed it as a control (fixed in WP 05). | Remove field, default, and validation. | `src/types/index.ts`, `src/store/utils.ts`, `docs/SETTINGS.md` |

## 3. Other settings follow-ups

| Item | Status | Description | Suggested later work | Files |
|---|---|---|---|---|
| "Show Active Glow" label mismatch | Open | Indicators → Active Tab shows label **Show Active Glow** (registry id `show-active-glow`), but it toggles `showActiveIndicator`, which controls the active tab indicator bar. | Rename label/registry id to "Show Active Indicator" (or similar) and update tests/docs. Check `e2e` selectors. | `src/components/IndicatorsTab.tsx`, `docs/SETTINGS.md` |
| Hard-coded theme preview colors | Open | `THEME_OPTIONS` in `AppearanceTab.tsx` duplicates colors from `THEME_DEFINITIONS` (`src/utils/themeDefs.ts`). Two sources can drift. | Read preview colors from `THEME_DEFINITIONS`. | `src/components/AppearanceTab.tsx`, `src/utils/themeDefs.ts` |
| System theme has no live OS listener | Open | `resolveTheme('system')` checks `matchMedia` only when settings change. If the OS theme changes while the app is open, the app does not update. | Add a `matchMedia('(prefers-color-scheme: dark)')` change listener that re-applies theme variables when `theme === 'system'`. | `src/store/slices/useAppearanceSlice.ts` |
| Sidebar width clamp bug | Open | Layout sidebar width clamp can go below `SIDEBAR_MIN_WIDTH` when the window is narrow. Control is hidden by WP 01, so this is latent. | Fix clamp if the width setting returns (see section 1). | `src/components/LayoutTab.tsx` |
| `animationIntensity` only affected cleanup delays | Scheduled (WP 04) | The setting did not change CSS animations or transitions. | WP 04 wires it to a root attribute and CSS, and keeps cleanup delays aligned. Remove this row when WP 04 lands. | `src/components/AppearanceTab.tsx`, `src/store/slices/useAppearanceSlice.ts`, `src/index.css`, `LivePanel.tsx`, `VaultPanel.tsx` |
| `themeElements.text` controls only text color | Scheduled (WP 04) | The UI label was "Text & Borders" but borders followed `Panels`. | WP 04 adds a `Borders` toggle, renames the toggle to `Text`, and updates docs. Remove this row when WP 04 lands. | `src/types/index.ts`, `src/store/slices/useAppearanceSlice.ts`, `src/components/AppearanceTab.tsx` |
| Accent "None" shows stylesheet fallback | Scheduled (WP 05, docs only) | `accent === 'none'` removes `--gx-accent`; the style sheet root fallback shows (`#7f22fe`, or `#ef4444` in light mode). | Decision: keep behavior, document it. Optional: add a hint under the None option in Appearance. | `src/store/slices/useAppearanceSlice.ts`, `src/index.css`, `docs/SETTINGS.md` |
| Settings load does not validate all fields | Scheduled (WP 03) | Invalid stored values can override defaults. | WP 03 adds a full sanitizer, saves cleaned data, and shows a toast with what was fixed. Remove when WP 03 lands. | `src/store/utils.ts`, `src/store/useStore.ts` |
| Duplicate / conflicting hotkey defaults | Scheduled (WP 03) | Manifest command and custom manager hotkey share `Primary+Shift+M`. Default objects are duplicated in `utils/hotkeys.ts`, `store/utils.ts`, and `contentScript.ts`. | WP 03 changes the custom default, imports one source, and migrates old stored defaults once. | `public/manifest.json`, `src/utils/hotkeys.ts`, `src/store/utils.ts`, `src/contentScript.ts` |
| Restore toggles also control Transfer window import | Scheduled (WP 05, docs only) | `restorePinnedState`, `restoreMutedState`, `restoreFrozenState` live on the Vault tab but also apply to Transfer dialog window import. No Transfer controls exist. | Decision: keep on Vault tab. Document the cross-use in `docs/SETTINGS.md`. Optional later: add a hint in the Transfer dialog. | `src/components/VaultSettings.tsx`, `src/components/TransferDialog.tsx` |
| Settings search duplicate sections and expansion bug | Scheduled (WP 02) | Control matches duplicated into the Sections list; clicking a result collapsed the target section because the clear-search effect restored old expansions. | WP 02 fixes both. | `src/components/AppearanceSettingsPanel.tsx` |
| Search highlights only 24 of 123 controls | Scheduled (WP 02) | Appearance and Behavior had no highlight wiring; many Layout/Indicators/Advanced controls missing; `ColorPalette` has no highlight prop. | WP 02 wires every control and adds `ColorPalette` highlight. | `src/components/*Tab.tsx`, `src/components/ui/ColorPalette.tsx` |
| Settings docs drifted from code | Scheduled (WP 05) | Wrong tab locations, wrong option lists, wrong retry count, lists dead/legacy fields as controls. | WP 05 updates `docs/SETTINGS.md`. Leave `docs/old/SETTINGS-legacy.md` alone. | `docs/SETTINGS.md` |

## 4. Checklist for removing a legacy setting later

1. Confirm no runtime reader with a full-repo search of the setting key.
2. Remove the field from `AppearanceSettings` (and any dedicated type in `src/types/index.ts`).
3. Remove the default and validation/merge logic in `src/store/utils.ts` (keep migration code only if needed for old data).
4. Remove the control from the tab UI and its `SETTING_SECTIONS` entry in the tab component.
5. Remove unused constants, imports, and helper state.
6. Update tests that include the key in mock settings (`AppearanceSettingsPanel.test.tsx`, tab tests, `typeGuards.test.ts`, `export.test.tsx`, sync/init tests) and E2E fixtures.
7. Update `docs/SETTINGS.md` and this backlog.
8. Run `npm run test:fail-only`, relevant tests, and `npm run build`.
