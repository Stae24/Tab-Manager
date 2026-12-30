# Settings Rework Plan (Main)

> **Status:** Archived (2026-12-30). WP 01–05 are done. Open follow-ups moved to [settings-backlog.md](../../settings-backlog.md).

**Status:** Done (2026-12-30). WP 01–05 are done.
**Date:** 2026-12-29
**Open work:** None for this plan. Remaining follow-ups are in [settings-backlog.md](../../settings-backlog.md).

This is the main plan and holds all decisions and requirements. Each work package is also a self-contained brief that can be handed to another agent. Work packages touch overlapping files, so follow the order in [Suggested order](#suggested-order).

## Decisions (user answers)

| # | Topic | Decision |
|---|-------|----------|
| 1 | Dead settings | Hide them now. Keep stored keys, types, and defaults for compatibility. Write them in [settings-backlog.md](../../settings-backlog.md) to implement or remove later. |
| 2 | Reset to Defaults + vault sync | Reset must call `setVaultSyncEnabled` for the sync part instead of writing `vaultSyncEnabled` directly. |
| 3 | Accent "None" | Keep the current fallback. Document it: None removes the inline accent and the style sheet fallback shows (`#7f22fe` dark, `#ef4444` light). |
| 4 | Manager hotkey | Keep both shortcuts (Chrome command + custom hotkey). Give the custom hotkey a different default. |
| 5 | Settings search results | Do not show duplicate sections. A section appears under Sections only when its title or category matches, not when only one of its controls matches. |
| 6 | Settings search memory | Keep as is. Search text, active tab, and open sections persist across close and reopen. Do not change this. |
| 7 | Restore settings scope | Keep the three restore toggles on the Vault tab. Explain in docs that Transfer window import uses them. |
| 8 | Highlighting | Add highlight support to all visible controls. |
| 9 | Load cleanup | Check all fields on load. Replace bad values with defaults. Show a toast that says what was fixed. |
| 10 | Animation intensity | Make `animationIntensity` control CSS animations and transitions too. |
| 11 | Theme elements | Add a `Borders` toggle. Borders no longer follow `Panels`. |
| 12 | Docs | Update `docs/SETTINGS.md`. Leave `docs/old/SETTINGS-legacy.md` alone. |

## Baseline snapshot (before WP 01)

- Settings registry: 37 sections, 123 controls across 6 tabs.
- Highlight support: 24 of 123 controls (Layout 5, Indicators 7, Advanced 5, Vault 7; Appearance 0, Behavior 0).
- Dead controls shown in the UI: `iconPack`, `loadingSpinnerStyle` (Appearance); `sidebarDockSide`, `sidebarLayoutMode`, `sidebarWidthPx`, `sidebarWidthMaxPct` (Layout).
- After WP 01 hides these controls and their three empty sections, expect about 34 sections and 117 controls. Recount after the change and update tests and docs. (Recounted after WP 01: 34 sections, 117 controls.)
- Unused legacy fields with no UI: `customFontFamily`, `groupTabGap`, `menuPosition`, `sidebarPanelPadding`, `managerPanelPadding`, `panelHeaderPaddingX`, `panelHeaderPaddingY`, `disableProximityGap`.
- Load validation: `isAppearanceSettings` does not check many fields, and `mergeAppearanceSettings` copies stored values over defaults even when some are invalid.
- Manager hotkey default: the custom default and the manifest command default are the same keys on every platform. `matchesHotkey` treats `ctrl + meta` as the primary modifier, so the custom default `Primary+Shift+M` matches `Ctrl+Shift+M` on Windows/Linux and `Command+Shift+M` on Mac. The manifest `toggle-island-manager` command uses those same defaults.

## Work packages

| Doc | Scope | Depends on |
|-----|-------|------------|
| [01-hide-unused-settings.md](./01-hide-unused-settings.md) | Hide dead controls and empty sections; remove them from search registries. Keep types, defaults, and stored data. | Nothing |
| [02-search-and-highlighting.md](./02-search-and-highlighting.md) | Search dedupe, fix result-click expansion bug, highlight every visible control. | 01 |
| [03-data-hotkeys-and-load.md](./03-data-hotkeys-and-load.md) | Reset + vault sync, manager hotkey defaults and migration, load sanitize + toast. | 01 (overlaps `store/utils.ts` with 04) |
| [04-appearance-and-animation.md](./04-appearance-and-animation.md) | Borders toggle, CSS animation intensity, accent None docs note. | 02, 03 |
| [05-update-settings-docs.md](./05-update-settings-docs.md) | Rewrite `docs/SETTINGS.md` to match the code after 01–04. | 01–04 |
| [settings-backlog.md](../../settings-backlog.md) | Reference: hidden controls, legacy fields, and other setting follow-ups. | None |

### Suggested order

1. **WP 01** — hide dead controls. This changes registries and tests that later packages use.
2. **WP 02** — search and highlighting. Use the post-01 registry list.
3. **WP 03** — data, hotkeys, load cleanup. Adds the sanitizer and hotkey defaults.
4. **WP 04** — borders toggle and animation intensity. Uses the sanitizer from WP 03 and adds a new highlighted control from WP 02.
5. **WP 05** — docs update, last so the text matches the final code.

Do not run two agents in parallel on packages that edit the same files. WP 02, 03, and 04 all edit `AppearanceTab.tsx`, `AppearanceSettingsPanel.tsx`, `store/utils.ts`, or `types/index.ts` to some degree. Run them in order or coordinate file ownership.

## Full requirement summary

### WP 01 — Hide unused settings

- Remove the Appearance **Icon Pack** and **Loading Spinner** sections from the UI and from `AppearanceTab` `SETTING_SECTIONS`.
- Remove the Layout **Sidebar** section (Dock Side, Layout Mode, Sidebar Width, Max Width) from the UI and from `LayoutTab` `SETTING_SECTIONS`. Keep **Sidebar Spacing**.
- Do not remove the fields from `AppearanceSettings`, defaults, or `isAppearanceSettings`. Existing stored values stay valid and untouched.
- Delete code that exists only for the hidden Layout sidebar controls (width state, effects, unused imports/constants) when it has no other user.
- Update unit tests and any E2E selectors that use these controls.
- Record the hidden settings in [settings-backlog.md](../../settings-backlog.md) (already written).

### WP 02 — Settings search and highlighting

- Sections list matches on section title or category only. A control match must not create a section entry. Controls still appear under **Controls**.
- Category searches keep their current behavior: the category row shows, and every section in that category matches through its category.
- Fix the expansion bug: clicking a control result or a section result must open the target section and keep it open. Clicking the clear button (or emptying the search) restores the sections that were open before the search started.
- Clicking a control result switches to the right tab, expands and scrolls to the control, and shows the highlight ring for the usual ~3 seconds.
- Keep search state across close/reopen (decision #6). Do not add a reset on close.
- Add `highlightedControl` support to `BehaviorTab` (pass it from the panel) and wire every control in every tab so search can highlight and scroll to it.
- Add a `highlighted` prop to `ColorPalette` (and any custom control that lacks one), using the same ring + `scrollIntoView` pattern as `Toggle`, `Slider`, and `Dropdown`.
- Tests: search dedupe, result-click expansion, clear-search restore, highlight on every tab (including previously uncovered controls), `ColorPalette` highlight.

### WP 03 — Data, hotkeys, and load cleanup

**Reset to Defaults + vault sync**
- Footer Reset must reset non-sync settings with `setAppearanceSettings(defaults without vaultSyncEnabled)`.
- If `vaultSyncEnabled` differs from the default (`true`), call `setVaultSyncEnabled(true)` so the vault mode actually switches. If it already matches, do not call it.
- On failure, log the error, keep the current sync setting, and show a toast/notification if a global toast is available.
- Tests: Reset calls both paths correctly; skips the toggle when already default; handles failure.

**Manager hotkey**
- Keep both the manifest command (`public/manifest.json` → `toggle-island-manager`, `Ctrl+Shift+M` / `Command+Shift+M`) and the custom `managerPageHotkey`.
- Change `DEFAULT_MANAGER_PAGE_HOTKEY` in `src/utils/hotkeys.ts` to a non-conflicting default. Use `Alt+Shift+M` (`{ code: 'KeyM', ctrl: false, meta: false, alt: true, shift: true }`) unless a conflict is found.
- Remove duplicate default hotkey objects in `src/store/utils.ts` and `src/contentScript.ts`; import them from `src/utils/hotkeys.ts`.
- Migrate stored settings once: replace the old default (`Primary+Shift+M`, i.e. `KeyM` with `ctrl` and `meta` both `true`, `alt: false`, `shift: true`) with the new default. Use a one-time marker field so a user can later pick the old key on purpose without it being overwritten on every load.
- Document both shortcuts and where each is changed (WP 05).

**Load cleanup + toast**
- Sanitize every `AppearanceSettings` field on load/merge: outer fields, nested `themeElements`, and hotkey bindings. Replace invalid types, invalid enum values, non-finite numbers, and malformed objects with defaults. Keep valid values.
- Keep legacy migrations working: `panelHeaderPaddingX/Y` → granular left/right/top/bottom, and boolean `themeElements.accent` → accent mode.
- Missing optional fields use defaults silently. The toast is only for stored values that exist but are invalid.
- Return the list of fixed fields from the sanitizer. `mergeAppearanceSettings` must keep its current return type; add a companion sanitize function that also returns the fixed field list.
- Apply the same sanitization when the settings watcher receives external changes, so bad remote data cannot enter state.
- If fields were fixed: persist the cleaned settings and show one toast. Reuse the existing global toast (`showHistoryToast` → `HistoryToast` in `Dashboard`) or a shared toast if needed. Message must show what happened in plain words, e.g. `Fixed 2 invalid settings: Theme, Border radius`. Keep it short; if the toast cuts text, allow wrapping.
- Do not show a toast when load is clean. Avoid save/toast loops from the watcher.
- Tests: invalid/missing values per field group, nested objects, hotkey bindings, migration cases, no toast on clean load, toast message lists fixed fields, watcher sanitizes remote values.

**Accent None**
- No code change. Document the fallback in WP 05.

### WP 04 — Appearance and animation

**Borders toggle**
- Add `borders: boolean` to `ThemeElementsConfig`, default `true`.
- Update `defaultAppearanceSettings`, validation, and merge. Old stored `themeElements` without `borders` must default to `true` without a toast. Merge nested `themeElements` with defaults instead of replacing it wholesale.
- `applyThemeVariables` in `useAppearanceSlice.ts`: `--base-border` follows `borders` (active theme border on / fallback theme border off). `--base-gray` still follows `panels`.
- UI in Appearance → Themed Elements: add a **Borders** toggle with a lucide icon. Rename **Text & Borders** to **Text** and update the descriptions. Add the search registry control and highlight support.
- Tests: default true, slice border on/off, old-data merge, toggle behavior, search/highlight.

**Animation intensity**
- `animationIntensity` (`full | subtle | off`) must control CSS animations and transitions, not only the panel cleanup delays.
- Set a root attribute or class from `useAppearanceSlice` whenever `animationIntensity` is set, including the initial load path.
- Add CSS in `src/index.css`:
  - `full`: unchanged.
  - `subtle`: shorter/less motion for CSS animations and transitions.
  - `off`: disable non-essential animations and transitions (instant state changes). Keep loading states visible (a static spinner is fine) and keep the UI functional.
- Keep JS cleanup delays in `LivePanel` and `VaultPanel` in line with the same setting.
- Tests: slice sets the attribute on change and on load; document manual/E2E check for the visual result.

**Accent None** — docs only, no runtime change (see WP 05 and decision #3).

### WP 05 — Update settings docs

- Update `docs/SETTINGS.md` only. Do not edit `docs/old/SETTINGS-legacy.md`.
- Fix all known drift listed in [05-update-settings-docs.md](./05-update-settings-docs.md) and check every line against the code after WP 01–04.
- Add a short note in `docs/README.md` if needed (already added for this plan folder).

## Backlog summary

Full tables are in [settings-backlog.md](../../settings-backlog.md).

- **Hidden by WP 01 (hidden controls):** `iconPack`, `loadingSpinnerStyle`, `sidebarDockSide`, `sidebarLayoutMode`, `sidebarWidthPx`, `sidebarWidthMaxPct`.
- **Legacy stored fields (no UI, keep compatibility):** `customFontFamily`, `groupTabGap`, `menuPosition`, `sidebarPanelPadding`, `managerPanelPadding`, `panelHeaderPaddingX`, `panelHeaderPaddingY`, `disableProximityGap`.
- **Other settings follow-ups (later):** "Show Active Glow" label mismatch, hard-coded theme preview colors, no live system-theme listener, Layout sidebar width clamp below the minimum, label/description polish, legacy field removal checklist.

## Verification (every code work package)

Follow `AGENTS.md`:

- `npm run test:fail-only` — must print nothing (no failing tests).
- Focused unit/component tests for changed files, then relevant E2E specs (`e2e/settings-ui.spec.ts`, `e2e/settings-resilience.spec.ts`, `e2e/hotkeys.spec.ts`) when UI or hotkeys change.
- `npm run build` — must pass.
- Never run `npm run dev`.
- No `as any`, `@ts-ignore`, or `@ts-expect-error`. Use `unknown` for caught errors and narrow it.
- Never call `chrome.*` directly; use `settingsService`, `tabService`, `vaultService`, and storage services.
- Use `logger` with bracketed context.
- Use existing UI components (`src/components/ui`), lucide-react icons, tailwind, `cn`, and clsx.
