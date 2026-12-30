# WP 03 — Data, Hotkeys, and Load Cleanup

**Status:** Done (2026-12-30); archived (2026-12-30).
**Date:** 2026-12-29
**Main doc:** [README.md](./README.md)
**Depends on:** WP 01. Shares `src/store/utils.ts` with WP 04; run before WP 04.

## Goal

Fix three data-level settings issues:

1. Reset to Defaults must switch vault sync through the real service path.
2. The custom manager hotkey must not use the same default as the Chrome command.
3. Loading must validate every field, replace bad values with defaults, persist the cleaned values, and show a toast with what changed.

## A. Reset to Defaults + vault sync

**File:** `src/components/AppearanceSettingsPanel.tsx` (footer Reset button, around lines 570–585).

**Current behavior:** the button calls `setAppearanceSettings({ ...defaultAppearanceSettings })`. That writes `vaultSyncEnabled` directly into state and storage, but it does not call `setVaultSyncEnabled`. The vault sync mode can stay on the old mode and `effectiveSyncEnabled` can get out of step.

**Required behavior:**

1. Reset all non-sync settings to defaults. Build the payload without `vaultSyncEnabled`, for example by destructuring the default object:
   ```ts
   const { vaultSyncEnabled: defaultSync, ...restDefaults } = defaultAppearanceSettings;
   setAppearanceSettings(restDefaults);
   ```
   `setAppearanceSettings` accepts a partial, so this is safe.
2. Read the current `vaultSyncEnabled` from the store state or component props.
3. If the current value differs from `defaultAppearanceSettings.vaultSyncEnabled` (`true`), `await setVaultSyncEnabled(defaultAppearanceSettings.vaultSyncEnabled)`. This function is in `src/store/slices/useVaultSlice.ts` (around line 552) and handles the vault storage mode switch and `effectiveSyncEnabled`.
4. If the current value already matches the default, do not call `setVaultSyncEnabled`.
5. Handle failure:
   - `setVaultSyncEnabled` returns a `VaultStorageResult` (check its shape in `useVaultSlice.ts`). Treat `success: false` and thrown errors as failure.
   - On failure, log with `logger.error('[AppearanceSettingsPanel] ...', error)` (narrow `unknown`).
   - Keep the current sync setting (do not force it to `true` in state).
   - Show an error/warning toast if a toast is available in the store (see toasts in part C; `showHistoryToast`).
   - The non-sync settings still reset to defaults.
6. The footer button is async-safe: prevent double clicks while the async reset runs or ignore the result safely. A simple guard is fine.

**Tests** (`src/components/__tests__/AppearanceSettingsPanel.test.tsx`):

- Current `vaultSyncEnabled: false`: clicking Reset calls `setAppearanceSettings` with defaults that do **not** contain `vaultSyncEnabled`, and calls `setVaultSyncEnabled(true)`.
- Current `vaultSyncEnabled: true`: clicking Reset does not call `setVaultSyncEnabled`.
- Failure result or rejected promise: sync value is not forced, error is logged, and a toast is shown if the toast store is mocked in the test.

## B. Manager hotkey defaults

**Files:**

- `src/utils/hotkeys.ts` — `DEFAULT_MANAGER_PAGE_HOTKEY` (lines 28–30), `DEFAULT_SIDEBAR_TOGGLE_HOTKEY` (lines 24–26), `matchesHotkey`.
- `src/store/utils.ts` — duplicate private `DEFAULT_SIDEBAR_TOGGLE_HOTKEY` / `DEFAULT_MANAGER_PAGE_HOTKEY` (around lines 442–454).
- `src/contentScript.ts` — hard-coded fallback `managerPageHotkey` (around lines 10–15).
- `public/manifest.json` — `commands.toggle-island-manager` (lines 57–65), default `Ctrl+Shift+M`, mac `Command+Shift+M`.
- `src/components/BehaviorTab.tsx` — reset-to-default buttons and hotkey display.

**Conflict:** `matchesHotkey` treats a binding with both `ctrl: true` and `meta: true` as "primary modifier" (Ctrl on Windows/Linux, Cmd on Mac). `DEFAULT_MANAGER_PAGE_HOTKEY` is `{ code: 'KeyM', ctrl: true, meta: true, alt: false, shift: true }`, which resolves to `Ctrl+Shift+M` on Windows/Linux and `Command+Shift+M` on Mac — the same as the manifest command. Both handlers can open the manager page from one key press. Existing users also have this binding stored.

**Decision:** keep both shortcuts, but make the custom hotkey default different.

**Required changes:**

1. Change `DEFAULT_MANAGER_PAGE_HOTKEY` in `src/utils/hotkeys.ts` to:
   ```ts
   export const DEFAULT_MANAGER_PAGE_HOTKEY: HotkeyBinding = {
     code: 'KeyM', ctrl: false, meta: false, alt: true, shift: true
   };
   ```
   This is `Alt+Shift+M` (`Option+Shift+M` on Mac). Confirm it does not collide with the sidebar default (`Primary+Shift+Space`) or the manifest command. If a browser conflict is found during testing, use another non-conflicting binding and record it in the comment.
2. Remove the duplicate hotkey default objects in `src/store/utils.ts` and import `DEFAULT_SIDEBAR_TOGGLE_HOTKEY` and `DEFAULT_MANAGER_PAGE_HOTKEY` from `../utils/hotkeys`.
3. In `src/contentScript.ts`, import and use `DEFAULT_MANAGER_PAGE_HOTKEY` from `./utils/hotkeys` instead of the hard-coded object.
4. **One-time migration for stored settings:** existing synced settings have the old default stored. Add an optional marker field to `AppearanceSettings`, for example `hotkeyDefaultsVersion?: number`, with default value `1` in `defaultAppearanceSettings` (document it in the type comment). In `mergeAppearanceSettings` (and legacy migration path):
   - Read the **raw stored** `hotkeyDefaultsVersion` before merging defaults (the default spread would hide a missing field).
   - If the stored binding equals the old default (`code === 'KeyM'`, `ctrl === true`, `meta === true`, `alt === false`, `shift === true`) and the stored version is missing or `< 1`, replace `managerPageHotkey` with the new default and set `hotkeyDefaultsVersion: 1`.
   - If the stored binding is custom (not the old default) and the version is missing, keep the binding and set `hotkeyDefaultsVersion: 1`.
   - Users with version `1` keep their binding even if they choose the old `Primary+Shift+M` on purpose later.
   - Include the marker field in validation/sanitize logic from part C (optional finite number) so old data without it is accepted.
5. Do not change the manifest command default in this package.
6. Keep `matchesHotkey` and `formatHotkey` behavior. Check `formatHotkey` displays `Alt+Shift+M` correctly on Windows/Linux and Mac (`Option+Shift+M` or similar wording).

**Tests:**

- `src/store/__tests__/typeGuards.test.ts` / merge tests: old default binding migrates once; custom binding is kept; version marker stops repeat migration; old default chosen later with version 1 stays.
- `src/__tests__/contentScript.test.ts`: fallback/initial default matches the new `DEFAULT_MANAGER_PAGE_HOTKEY`; stored settings override it.
- `src/components/__tests__/BehaviorTab.test.tsx`: reset-to-default button sets the new default; hotkey display/validation works.
- Any other test that asserted the old binding.

**Docs:** WP 05 explains both shortcuts: Chrome command default `Ctrl+Shift+M` / `Command+Shift+M` (change at `chrome://extensions/shortcuts`) and custom hotkey default `Alt+Shift+M` (Behavior → Sidebar Actions, works on pages where the content script runs).

## C. Load cleanup + toast

**Files:**

- `src/store/utils.ts` — `isAppearanceSettings`, `mergeAppearanceSettings`, `sanitizeVaultIndicatorSettings`, `defaultAppearanceSettings`.
- `src/store/useStore.ts` — initial load (around lines 95–140) and `settingsService.watchSettings` handler (around lines 229–287).
- `src/components/HistoryToast.tsx` / `src/store/slices/useCommandSlice.ts` — existing global toast (`showHistoryToast`, `HistoryToastState`).
- `src/components/Dashboard.tsx` renders `<HistoryToast />`.
- Tests: `src/store/__tests__/typeGuards.test.ts`, `src/store/__tests__/useStoreInit.test.ts`, `src/store/__tests__/syncRecovery.test.ts`, `src/store/__tests__/sync.test.ts`, `src/services/__tests__/settingsService.test.ts`, `src/components/__tests__/HistoryToast.test.tsx` (if present).

**Goal:** every field in `AppearanceSettings` is checked on load. Bad stored values never enter state. A toast says what was fixed.

**Required behavior:**

1. Add a tolerant sanitizer in `src/store/utils.ts`, for example:
   ```ts
   export function sanitizeAppearanceSettings(settings: unknown): {
     settings: AppearanceSettings;
     fixedFields: string[];
   }
   ```
   Keep `mergeAppearanceSettings(settings: unknown): AppearanceSettings` and its return type unchanged for existing callers; it can delegate to the sanitizer and return `.settings`.
   - Keep `isAppearanceSettings` strict unless all callers/tests are updated. The existing tests expect invalid objects to return `false`. The sanitizer is the tolerant path for load/merge.
2. Check **every** field in `AppearanceSettings`:
   - Required outer fields (from `defaultAppearanceSettings`): booleans, valid enum values, finite numbers, strings, hotkey binding objects.
   - Nested `themeElements`: `background`, `panels`, `text` booleans; `accent` in `custom | theme | none`; plus `borders` after WP 04 adds it.
   - Hotkey bindings (`sidebarToggleHotkey`, `managerPageHotkey`): object with non-empty string `code` and boolean `ctrl`, `meta`, `alt`, `shift`.
   - Long list of optional fields (see `AppearanceSettings` in `src/types/index.ts`): check `undefined` or correct type; numbers must be finite (reject `NaN`, `Infinity`, strings, objects). Apply existing sanitizers for `vaultIndicatorStyle`, `vaultIndicatorColor`, and `vaultIndicatorBorderWidth` instead of re-implementing them.
   - Enum sets: `theme` (use `VALID_THEMES`), `tabDensity`, `animationIntensity`, `showAudioIndicators`, `vaultIndicatorStyle`, `borderRadius`, `buttonSize`, `iconPack`, `loadingSpinnerStyle`, `menuPosition`, `faviconSource`, `faviconFallback`, `faviconSize`, `tabElementOrder`, `toolbarClickAction`, `sidebarLayoutMode`, `sidebarDockSide`, `collapseExpandLayout`, `themeElements.accent`. Include optional enum fields from the type (`unsaveSavedTabs` booleans, etc.).
   - Any present-but-invalid value is replaced by its value from `defaultAppearanceSettings` (or the nested default for `themeElements`/hotkeys). Missing (`undefined`) optional fields use defaults silently and are **not** added to `fixedFields`.
   - Never throw for non-object input: return `defaultAppearanceSettings` and mark nothing (or all? keep `fixedFields` for present invalid keys only).
3. Keep existing legacy migrations:
   - `panelHeaderPaddingX/Y` → granular left/right/top/bottom when the granular fields are missing.
   - Boolean `themeElements.accent` → `custom | theme | none` mode.
   - Manager hotkey migration from part B.
   - Migrations that upgrade valid old formats must not add entries to `fixedFields` (no toast for normal upgrades).
4. Return `fixedFields` as the raw field keys that were present but invalid (for example `theme`, `themeElements.borders`, `sidebarToggleHotkey`). Do not include missing optional keys or successful migrations.
5. **Wire into the load path** (`src/store/useStore.ts`):
   - Replace the `mergeAppearanceSettings(...)` calls used during init with one sanitize call.
   - If `fixedFields.length > 0`, save the cleaned settings (the existing `setAppearanceSettings(mergedSettings)` in the init path already triggers `settingsService.saveSettings`; confirm it does and avoid extra duplicate writes), and show one toast.
   - Also sanitize in the `watchSettings` sync handler before applying external changes. If the incoming change fixes invalid values, do not let bad values into state; save back the cleaned value if needed, and avoid watcher/save loops (compare/only save when fixed).
6. **Toast:**
   - Reuse `showHistoryToast` (from `useCommandSlice`) via `useStore.getState().showHistoryToast({ kind: 'warning', message })` after init/settings state is ready. `<HistoryToast />` renders in `Dashboard`.
   - Message must say what happened in plain words, with readable labels, not raw keys. Map keys to labels (for example `theme` → `Theme`, `themeElements.background` → `Backgrounds`, `tabGap` → `Tab Gap`, `managerPageHotkey` → `Manager Page Hotkey`). If there are many, show the first few plus "and N more", for example: `Fixed 3 invalid settings: Theme, Tab Gap, and 1 more`.
   - `HistoryToast.tsx` currently uses `truncate` on the message span. Allow wrapping (for example `break-words` and remove truncation or keep a short message) so the user can read what happened.
   - No toast for clean loads, missing optional fields, or normal migrations.
   - Do not use `canUndo` for this toast.
7. **Tests:**
   - Sanitizer unit tests: invalid type for a boolean; invalid enum for each enum group (sample each); `NaN` / `Infinity` / string for numbers; malformed hotkey objects; malformed or partial `themeElements`; nested merge with old data missing new fields; valid values are preserved; missing optional fields do not add to `fixedFields`; non-object input.
   - Load path tests in `useStoreInit.test.ts`: settings with invalid values load with defaults and trigger one toast; clean settings trigger no toast; saved settings get the cleaned values.
   - Watcher/sync tests: invalid remote change is sanitized before state changes; no loop.
   - Toast message test: includes the fixed count and readable labels; `HistoryToast` renders the message.
   - Existing type guard tests must still pass or be updated only where the new behavior requires it.

## Acceptance criteria

- Reset to Defaults resets all non-sync settings and toggles vault sync through `setVaultSyncEnabled` only when needed; failures are logged and reported.
- Manifest command default and custom manager hotkey default are different; duplicate default objects are gone; old stored default migrates once.
- Every field in stored settings is validated on load and on external sync updates; bad values become defaults; cleaned data is saved.
- One readable toast appears when values were fixed; no toast on clean loads.
- All tests and `npm run build` pass. No `as any`, `@ts-ignore`, or `@ts-expect-error`.

## Outcome

- Reset to Defaults now writes non-sync defaults and calls `setVaultSyncEnabled(true)` only when the current sync value differs. Failures are logged and reported with a warning toast.
- Custom manager hotkey default is now `Alt+Shift+M`; duplicates were removed from `store/utils.ts` and `contentScript.ts`. Stored old defaults migrate once via `hotkeyDefaultsVersion`.
- `sanitizeAppearanceSettings` validates every field, nested `themeElements`, vault indicators, hotkeys, and the hotkey version marker. `mergeAppearanceSettings` keeps its return type and delegates to it. Legacy migrations do not produce toasts.
- Load init and the sync watcher sanitize settings, save fixed values, and show one readable toast with the fixed field labels. `HistoryToast` now wraps long messages.
- Added unit tests for the sanitizer, migrations, init load repair, watcher repair, Reset sync paths, and toast rendering.

## Verification

1. Focused tests:
   - `npx vitest run src/store/__tests__/typeGuards.test.ts src/store/__tests__/useStoreInit.test.ts src/store/__tests__/sync.test.ts src/store/__tests__/syncRecovery.test.ts src/__tests__/contentScript.test.ts src/components/__tests__/AppearanceSettingsPanel.test.tsx src/components/__tests__/BehaviorTab.test.tsx`
2. `npm run test:fail-only`
3. `npx playwright test e2e/hotkeys.spec.ts e2e/settings-resilience.spec.ts` (use `xvfb-run -a` on Linux if needed)
4. `npm run build`
