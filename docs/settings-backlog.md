# Settings Backlog — Hidden, Legacy, and Follow-up Settings

**Status:** Active reference document. Not a work package. Verified against the code 2026-12-30.
**Date:** 2026-12-30 (moved from `docs/settings-rework/BACKLOG.md`)
**Related:** [Settings rework archive](./old/settings-rework/README.md) · [SETTINGS.md](./SETTINGS.md)

This document collects settings that do nothing, settings that are kept only for stored data, and other setting issues that need work later. Keep this list up to date when a setting is implemented or removed.

## Legend

- **Hidden (WP 01):** removed from the Settings UI and search now. Stored key, type, default, and validation stay.
- **Legacy stored:** field exists in `AppearanceSettings` for saved data. No UI. Do not show it again unless the feature is built.
- **Scheduled:** has an agreed fix in a work package in this folder.
- **Open:** needs a later decision or implementation.

## 1. Dead controls hidden in WP 01

These controls were shown before WP 01, but no runtime code reads them. WP 01 hid them and removed their empty sections and search entries.

| Setting key | UI label | Location today | Why it does nothing | Later options | Key files |
|---|---|---|---|---|---|
| `iconPack` | Icon Style (section: Icon Pack) | Appearance tab | Stored, validated, defaulted, but no component uses it. Icons come directly from lucide-react. | Implement icon packs, or remove field, `IconPack` type, default, validation, constants, and tests. | `src/types/index.ts`, `src/store/utils.ts`, `src/components/AppearanceTab.tsx` |
| `loadingSpinnerStyle` | Spinner Animation (section: Loading Spinner) | Appearance tab | Stored and validated, but loading markup uses a fixed animation. No consumer. | Implement spinner styles, or remove field, `LoadingSpinnerStyle` type, default, validation, constants, and tests. | `src/types/index.ts`, `src/store/utils.ts`, `src/components/AppearanceTab.tsx` |
| `sidebarDockSide` | Dock Side (section: Sidebar) | Layout tab | No consumer. Sidebar placement is fixed by the extension layout. | Implement dock left/right, or remove field, `SidebarDockSide` type, default, validation, constants, and tests. | `src/types/index.ts`, `src/store/utils.ts`, `src/components/LayoutTab.tsx`, `src/constants.ts` |
| `sidebarLayoutMode` | Layout Mode (section: Sidebar) | Layout tab | No consumer. Overlay/push behavior is not implemented. | Implement overlay/push, or remove field, type, default, validation, constants, and tests. | Same as above |
| `sidebarWidthPx` | Sidebar Width (section: Sidebar) | Layout tab | No consumer. The sidebar is the Chrome side panel, whose width is controlled by the browser. | Implement resizable width if possible, or remove. If restored, fix the clamp bug below. | Same as above |
| `sidebarWidthMaxPct` | Max Width (section: Sidebar) | Layout tab | No consumer today. Its only former use was the Layout tab clamp logic for `sidebarWidthPx`, which WP 01 removed. | Implement with width, or remove. | Same as above |

**Empty sections hidden by WP 01:**

- Appearance → **Icon Pack** (control `icon-style`)
- Appearance → **Loading Spinner** (control `spinner-animation`)
- Layout → **Sidebar** (controls `dock-side`, `layout-mode`, `sidebar-width`, `max-width`)

Do not confuse Layout → **Sidebar** with **Sidebar Spacing** or Behavior → **Sidebar Actions**. Those stay.

**Note if sidebar width ever returns:** WP 01 removed the old clamp code from `LayoutTab.tsx`. `SIDEBAR_MIN_WIDTH`, `SIDEBAR_MAX_WIDTH_PCT_MIN`, and `SIDEBAR_MAX_WIDTH_PCT_MAX` stay in `src/constants.ts` and are currently unused. The old clamp could set the maximum below `SIDEBAR_MIN_WIDTH` when the window was narrow, so any new clamp must use `Math.max(SIDEBAR_MIN_WIDTH, ...)`.

## 2. Legacy stored fields (no UI)

Keep these for stored data compatibility. They are kept in the type, validated in `isAppearanceSettings`, and defaulted by `sanitizeAppearanceSettings` (`mergeAppearanceSettings` calls it) in `src/store/utils.ts`. Do not show them in Settings unless the feature is built.

| Setting key | Status | Why it exists | Later options | Notes / files |
|---|---|---|---|---|
| `customFontFamily` | Legacy stored; never had UI in current code | Optional string in type and default only. No font picker and no consumer. | Implement a font picker, or remove the field and default. | `src/types/index.ts`, `src/store/utils.ts` |
| `groupTabGap` | Legacy stored, marked `@deprecated` | Old group tab gap. Comment says the gap now uses `tabGap`. Still has a default and validation. | Remove field, default, validation, and related tests; confirm no runtime reader. | `src/types/index.ts`, `src/store/utils.ts`, `src/store/__tests__/typeGuards.test.ts` |
| `menuPosition` | Legacy stored | Old menu alignment setting. Context menus now open at the pointer (`menuPosition` state in `TabCard.tsx` and `Island.tsx` is unrelated local state). | Remove field, `MenuPosition` type, default, validation. | `src/types/index.ts`, `src/store/utils.ts` |
| `sidebarPanelPadding` | Legacy stored, marked `@deprecated` | Comment says use `panelListPaddingX` instead. No UI. No migration code copies the value. | Add migration to `panelListPaddingX` if desired, then remove field/default/validation. | `src/types/index.ts`, `src/store/utils.ts` |
| `managerPanelPadding` | Legacy stored, marked `@deprecated` | Comment says use `panelListPaddingX` instead. No UI. No migration code copies the value. | Same as `sidebarPanelPadding`. | Same |
| `panelHeaderPaddingX` | Legacy stored, marked `@deprecated` | Old horizontal panel header padding. `mergeAppearanceSettings` copies it to `panelHeaderPaddingLeft/Right` when the granular fields are missing. | Keep migration. Remove only if old stored data no longer matters; otherwise keep indefinitely. | `src/store/utils.ts` |
| `panelHeaderPaddingY` | Legacy stored, marked `@deprecated` | Old vertical panel header padding. Migration copies it to `panelHeaderPaddingTop/Bottom`. | Same as `panelHeaderPaddingX`. | `src/store/utils.ts` |
| `disableProximityGap` | Legacy stored, marked `@deprecated` | Comment says the proximity gap was replaced by a stable-layout drop indicator. No UI and no consumer. It was removed from the docs in WP 05. | Remove field, default, and validation. | `src/types/index.ts`, `src/store/utils.ts` |

## 3. Other settings follow-ups

| Item | Status | Description | Suggested later work | Files |
|---|---|---|---|---|
| "Show Active Glow" label mismatch | Open | Indicators → Active Tab shows label **Show Active Glow** (registry id `show-active-glow`), but it toggles `showActiveIndicator`, which controls the active tab indicator bar. | Rename label/registry id to "Show Active Indicator" (or similar) and update tests/docs. Check `e2e` selectors. | `src/components/IndicatorsTab.tsx`, `docs/SETTINGS.md` |
| Hard-coded theme preview colors | Open | `THEME_OPTIONS` in `AppearanceTab.tsx` duplicates colors from `THEME_DEFINITIONS` (`src/utils/themeDefs.ts`). Two sources can drift. | Read preview colors from `THEME_DEFINITIONS`. | `src/components/AppearanceTab.tsx`, `src/utils/themeDefs.ts` |
| System theme has no live OS listener | Open | `resolveTheme('system')` checks `matchMedia` only when settings change. If the OS theme changes while the app is open, the app does not update. | Add a `matchMedia('(prefers-color-scheme: dark)')` change listener that re-applies theme variables when `theme === 'system'`. | `src/store/slices/useAppearanceSlice.ts` |
| Sidebar width clamp | Open (latent) | WP 01 removed the old clamp code, so the bug is not in the code today. The width control is hidden. | If the width setting returns, clamp with `Math.max(SIDEBAR_MIN_WIDTH, ...)` (see section 1). | `src/components/LayoutTab.tsx`, `src/constants.ts` |
| Accent "None" hint | Open (optional) | Accent "None" removes `--gx-accent`, so the style sheet fallback shows. The behavior is now documented in `docs/SETTINGS.md`. | Optional: add a hint under the None option in Appearance. | `src/components/AppearanceTab.tsx` |
| Transfer restore hint | Open (optional) | The Vault tab restore toggles also apply to Transfer dialog window import. The cross-use is now documented in `docs/SETTINGS.md`. | Optional: add a hint in the Transfer dialog. | `src/components/TransferDialog.tsx` |

## 4. Completed in the settings rework (2026-12-30)

Work packages 01–05 are archived in [old/settings-rework/](./old/settings-rework/README.md).

- WP 02: fixed duplicate search sections and the expansion reset bug; highlighted every visible control, including `ColorPalette`.
- WP 03: added the full settings sanitizer, save of cleaned data, and readable toast; changed the custom manager hotkey default to `Alt+Shift+M` with one-time migration; Reset to Defaults now uses `setVaultSyncEnabled`.
- WP 04: wired `animationIntensity` to CSS via `data-animation-intensity`; added the `Borders` toggle and renamed the `Text` toggle.
- WP 05: updated `docs/SETTINGS.md`; documented accent None fallback, animation behavior, borders, hotkey defaults, restore cross-use in Transfer, retry count, load cleanup, and hidden/legacy fields.

## 5. Checklist for removing a legacy setting later

1. Confirm no runtime reader with a full-repo search of the setting key.
2. Remove the field from `AppearanceSettings` (and any dedicated type in `src/types/index.ts`).
3. Remove the default and validation/merge logic in `src/store/utils.ts` (keep migration code only if needed for old data).
4. Remove the control from the tab UI and its `SETTING_SECTIONS` entry in the tab component.
5. Remove unused constants, imports, and helper state.
6. Update tests that include the key in mock settings (`AppearanceSettingsPanel.test.tsx`, tab tests, `typeGuards.test.ts`, `export.test.tsx`, sync/init tests) and E2E fixtures.
7. Update `docs/SETTINGS.md` and this backlog.
8. Run `npm run test:fail-only`, relevant tests, and `npm run build`.
