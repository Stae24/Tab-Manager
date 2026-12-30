# WP 01 — Hide Unused Settings

**Status:** Done (2026-12-29); archived (2026-12-30).
**Date:** 2026-12-29
**Main doc:** [README.md](./README.md)
**Depends on:** Nothing.
**Backlog:** [settings-backlog.md](../../settings-backlog.md)

## Goal

Hide settings controls that change nothing from the Settings UI and from settings search. Do not delete the fields or stored data yet. They are recorded in [settings-backlog.md](../../settings-backlog.md) to implement or remove later.

## Scope

### Appearance tab (`src/components/AppearanceTab.tsx`)

Remove these two sections from both the UI and `SETTING_SECTIONS`:

1. **Icon Pack** — registry section `icon-pack`, control `icon-style` (`appearanceSettings.iconPack`).
2. **Loading Spinner** — registry section `loading-spinner`, control `spinner-animation` (`appearanceSettings.loadingSpinnerStyle`).

Remove the rendered `CollapsibleSection` blocks for these controls and any imports that become unused (for example `Type`, `MoreHorizontal`, and the `IconPack` / `LoadingSpinnerStyle` type imports if no longer used in the file).

### Layout tab (`src/components/LayoutTab.tsx`)

Remove the **Sidebar** section from both the UI and `SETTING_SECTIONS`:

- Registry section `sidebar`, controls:
  - `dock-side` → `sidebarDockSide`
  - `layout-mode` → `sidebarLayoutMode`
  - `sidebar-width` → `sidebarWidthPx`
  - `max-width` → `sidebarWidthMaxPct`

Also remove code that exists only for the sidebar width controls (the `sidebarWidthMaxPct` clamp state/effects and unused handlers around lines ~415–445) if it has no other user. Remove any imports and constants that become unused. Check whether `SIDEBAR_MIN_WIDTH` and similar constants are used elsewhere before touching them.

Keep these Layout sections: UI Scale, Tab Density, Tab Spacing, Buttons, **Sidebar Spacing**, Panel Layout, Panel Spacing, Search Bar, Menus & Dialogs, Settings Spacing.

Keep Behavior → **Sidebar Actions** (`toolbarClickAction`, `sidebarToggleHotkey`, `managerPageHotkey`). It is not part of this removal.

### What must NOT change

- Do not remove the fields from `AppearanceSettings` in `src/types/index.ts`.
- Do not remove the defaults in `defaultAppearanceSettings` (`src/store/utils.ts`).
- Do not remove them from `isAppearanceSettings` or `mergeAppearanceSettings`.
- Do not remove constants, types, or validation used by stored data, even if the UI no longer uses them.
- Do not change `docs/SETTINGS.md` in this package. WP 05 handles docs. (It is fine that the docs briefly mention sections that are now hidden; WP 05 runs last.)
- Do not change settings search UI logic in this package (WP 02). Just remove the stale `SETTING_SECTIONS` entries so search cannot find hidden controls.

## Files to touch

- `src/components/AppearanceTab.tsx`
- `src/components/LayoutTab.tsx`
- Tests:
  - `src/components/__tests__/AppearanceTab.test.tsx` (tests for `iconPack` / `loadingSpinnerStyle` around lines 170–185; also check the registry/search assertions)
  - `src/components/__tests__/LayoutTab.test.tsx` (sidebar tests around lines 145–180)
  - `src/components/__tests__/AppearanceSettingsPanel.test.tsx` (only if it asserts the removed sections/controls; mock settings objects can keep the fields)
  - E2E specs under `e2e/` if they click or search these controls (`settings-ui.spec.ts`, `settings-resilience.spec.ts`).

## Acceptance criteria

- The Appearance tab no longer shows **Icon Pack** or **Loading Spinner**.
- The Layout tab no longer shows **Sidebar** (Dock Side, Layout Mode, Sidebar Width, Max Width).
- Searching "Icon Pack", "Spinner Animation", "Dock Side", "Layout Mode", "Sidebar Width", or "Max Width" returns no controls and no related sections.
- Existing saved values for these fields still load and validate without warnings or toasts.
- Settings still save and sync normally.
- No TypeScript unused-symbol errors; no `as any`, `@ts-ignore`, or `@ts-expect-error`.

## Verification

Run in this order:

1. Focused tests:
   - `npx vitest run src/components/__tests__/AppearanceTab.test.tsx src/components/__tests__/LayoutTab.test.tsx src/components/__tests__/AppearanceSettingsPanel.test.tsx`
2. `npm run test:fail-only` — must print nothing.
3. Relevant E2E if selectors changed: `npx playwright test e2e/settings-ui.spec.ts e2e/settings-resilience.spec.ts` (use `xvfb-run -a` on Linux if needed).
4. `npm run build` — must pass.

## Outcome

- Appearance: **Icon Pack** and **Loading Spinner** sections and their registry entries removed; `Type`, `MoreHorizontal`, `IconPack`, `LoadingSpinnerStyle` imports dropped.
- Layout: **Sidebar** section, its registry entry, the `sidebarWidthMaxPct` resize/clamp state and effects, the `Sidebar` icon, `useState`/`useEffect` imports, and the `SidebarLayoutMode`/`SidebarDockSide` type imports removed.
- `SIDEBAR_MIN_WIDTH`, `SIDEBAR_MAX_WIDTH_PCT_MIN`, `SIDEBAR_MAX_WIDTH_PCT_MAX` stay in `src/constants.ts`. The clamp code that used them was removed, so they are currently unused and kept for the (still open) sidebar width follow-up in [settings-backlog.md](../../settings-backlog.md).
- Settings registry is now 34 sections and 117 controls.
- Tests: `AppearanceTab.test.tsx` and `LayoutTab.test.tsx` now assert the hidden sections are gone instead of interacting with them.

## Follow-up

The hidden settings and their later implementation/removal options are listed in [settings-backlog.md](../../settings-backlog.md). Update that file when a decision changes or one of these is implemented/removed.
