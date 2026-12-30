# WP 04 — Appearance and Animation

**Status:** Done (2026-12-30); archived (2026-12-30).
**Date:** 2026-12-29
**Main doc:** [README.md](./README.md)
**Depends on:** WP 02 (highlight wiring for the new Borders control) and WP 03 (sanitizer/merge changes in `src/store/utils.ts`).

## Goal

1. Add a **Borders** toggle to Themed Elements. Border color no longer follows the Panels toggle.
2. Make `animationIntensity` control CSS animations and transitions, not only JS cleanup delays.
3. Accent "None" has no runtime change; it is documented in WP 05.

## A. Borders toggle

**Current behavior:** `ThemeElementsConfig` is `{ background, panels, text, accent }`. `applyThemeVariables` in `src/store/slices/useAppearanceSlice.ts` (lines ~24–42) sets `--base-border` from `activeTheme.border` when `panels` is on, else from `fallbackTheme.border`. The UI label is "Text & Borders", but the Text toggle only sets `--base-text`.

**Required changes:**

1. **Type** (`src/types/index.ts`):
   ```ts
   export interface ThemeElementsConfig {
     background: boolean;
     panels: boolean;
     text: boolean;
     borders: boolean;
     accent: AccentMode;
   }
   ```
2. **Defaults** (`src/store/utils.ts`): add `borders: true` to `defaultAppearanceSettings.themeElements`.
3. **Validation and merge** (`src/store/utils.ts`):
   - `isAppearanceSettings` must validate `borders` as a boolean when present; old stored settings may not have it.
   - `mergeAppearanceSettings` / the WP 03 sanitizer must deep-merge `themeElements`:
     ```ts
     themeElements: {
       ...defaultAppearanceSettings.themeElements,
       ...(stored.themeElements after validation)
     }
     ```
     Missing `borders` in old data becomes `true` silently (no toast). An invalid stored `borders` (for example `"yes"`) becomes `true` and appears in `fixedFields`.
   - Update existing test fixtures that build `themeElements` literals without `borders` if the strict guard now requires it; keep migration tests for old data.
4. **Runtime** (`src/store/slices/useAppearanceSlice.ts`):
   - In `applyThemeVariables`, change:
     ```ts
     root.style.setProperty('--base-border', safeElements.borders ? activeTheme.border : fallbackTheme.border);
     ```
   - Keep `--base-gray` on `safeElements.panels`.
   - Update the `safeElements` fallback literal to include `borders: true`.
   - Changing any `themeElements` field already calls `applyThemeVariables`; confirm toggling Borders updates immediately.
5. **UI** (`src/components/AppearanceTab.tsx`):
   - In the Themed Elements section, add a fourth tile/toggle for **Borders** with a lucide-react icon (for example `Square`, `Frame`, or `BorderAll` — pick one that exists in the installed lucide-react version).
   - Rename the Text toggle label from "Text & Borders" to "Text" and update descriptions:
     - `theme-backgrounds` — Backgrounds / "Main app background color"
     - `theme-panels` — Panels & Sidebars / "Islands, settings panels, and context menus"
     - `theme-text` — Text / "Text color" (not borders)
     - `theme-borders` — Borders / "Outline and divider colors"
   - Update `SETTING_SECTIONS` for `themed-elements` with the new control (`id: 'theme-borders'`, label `Borders`, keywords including `border`, `outline`, `divider`, `theme`).
   - Wire `highlighted` for all four tiles using the WP 02 pattern (ring + scroll-into-view).
   - Keep the existing preview tile styles; use the same selected/unselected classes.
6. **Tests:**
   - `AppearanceTab.test.tsx`: toggling Borders calls `setAppearanceSettings({ themeElements: { ...current, borders: false } })`; highlight for `theme-borders`; registry includes the control.
   - Slice tests (where appearance slice tests live, or add one): `applyThemeVariables` sets `--base-border` from the active theme when `borders` is true and fallback when false; `--base-gray` still follows `panels`.
   - `typeGuards.test.ts` / merge tests: old `themeElements` without `borders` merges to `borders: true` with no fixed-field entry; invalid type is fixed; valid `false` is preserved.
7. **Docs:** WP 05 updates Themed Elements and removes the old border-follows-panels wording.

## B. Animation intensity controls CSS

**Current behavior:** `animationIntensity` (`'full' | 'subtle' | 'off'`, default `'full'`) is read only in `src/components/LivePanel.tsx` (around line 298) and `src/components/VaultPanel.tsx` (around lines 113 and 125) to set `cleanupDelay` (500 / 200 / 0 ms). CSS animations (`animate-*` classes, `transition-*`, keyframes in `src/index.css`) ignore it.

**Decision:** make `animationIntensity` control CSS animations and transitions too.

**Required changes:**

1. **Apply a root attribute** in `src/store/slices/useAppearanceSlice.ts`:
   - Add a helper, for example `applyAnimationIntensity(intensity: AnimationIntensity)` that sets `document.documentElement.dataset.animationIntensity = intensity` (or removes the attribute for `full`).
   - Call it from `setAppearanceSettings` whenever `newSettings.animationIntensity` is present (also when the theme changes or on initial settings application). The init path calls `setAppearanceSettings(mergedSettings)`, which includes `animationIntensity`, so the attribute gets set on load.
   - Also make sure a fresh app start with default `full` has no stale attribute (remove/leave unset).
   - Keep the attribute in sync when `setAppearanceSettings` is called from sync watchers (it already goes through the same slice).
2. **CSS** (`src/index.css`):
   - Add rules keyed on `html[data-animation-intensity="subtle"]` and `html[data-animation-intensity="off"]`.
   - Requirements per mode:
     - `full`: no overrides. Everything behaves as today.
     - `subtle`: shorter and/or reduced CSS animations and transitions. A simple robust approach is to cap durations globally, for example:
       ```css
       :root[data-animation-intensity="subtle"] *,
       :root[data-animation-intensity="subtle"] *::before,
       :root[data-animation-intensity="subtle"] *::after {
         animation-duration: 200ms !important;
         transition-duration: 120ms !important;
       }
       ```
       Adjust values if needed for a good feel. Keep the UI functional and keep loading indicators visible.
     - `off`: disable non-essential animations and transitions, for example:
       ```css
       :root[data-animation-intensity="off"] *,
       :root[data-animation-intensity="off"] *::before,
       :root[data-animation-intensity="off"] *::after {
         animation: none !important;
         transition: none !important;
         scroll-behavior: auto !important;
       }
       ```
       Check that loading states still make sense when the spinner animation is off (a visible static spinner/icon is fine). Check that the highlight ring from search still shows (ring classes should remain; the pulse stops).
   - Do not use `!important` on layout or visibility. Do not break `@media (prefers-reduced-motion)` handling if present.
   - Check for existing `@keyframes` and `animation` uses in `src/index.css` that should be covered automatically by the global selector; test the main UI visually or with E2E.
3. **Keep JS cleanup delays aligned** in `LivePanel.tsx` and `VaultPanel.tsx` (500 / 200 / 0 ms). No behavior change there.
4. **Tests:**
   - Slice tests: setting `animationIntensity: 'subtle'` sets `data-animation-intensity="subtle"` on `document.documentElement`; `'off'` sets `"off"`; `'full'` removes it or sets `"full"` consistently; initial load applies the stored value.
   - Optional component test: `AppearanceTab` dropdown still calls `setAppearanceSettings({ animationIntensity: ... })` (existing test likely covers this).
   - Manual/E2E check: switch each mode and confirm pulses/slide transitions slow/shorten/stop and the app still works. Record what you checked in the PR/commit note.
5. **Docs:** WP 05 describes what each mode does.

## C. Accent "None" (no runtime change)

Decision #3: keep the current fallback. `accentMode === 'none'` removes `--gx-accent`; the style sheet fallback shows (`#7f22fe` in `src/index.css` root, `#ef4444` in the light-mode media query). Do not change `useAppearanceSlice.ts` or `index.css` for this. WP 05 documents it. Optional (not required): add a small hint under the None option in `AppearanceTab` saying which color is used.

## Acceptance criteria

- Themed Elements shows four options: Backgrounds, Panels & Sidebars, Text, Borders. Borders toggles `--base-border` independently of Panels.
- Old stored settings load with `borders: true` and no warning toast.
- `animationIntensity` changes CSS animation/transition behavior for `full`, `subtle`, and `off`, and the attribute is applied on load and when changed.
- UI remains functional in `off` mode; loading and highlight indicators remain visible.
- Tests, `npm run test:fail-only`, `e2e/settings-ui.spec.ts` (relevant), and `npm run build` pass.
- No `as any`, `@ts-ignore`, or `@ts-expect-error`.

## Outcome

- Added `borders: boolean` to `ThemeElementsConfig` (default `true`). `isAppearanceSettings` accepts old data without it; the sanitizer fills missing `borders` silently and reports invalid values.
- `applyThemeVariables` now sets `--base-border` from `borders` (active theme border on, fallback border off). `--base-gray` still follows `panels`.
- Appearance → Themed Elements now shows Backgrounds, Panels & Sidebars, Text, and Borders. The Text label and description no longer mention borders. Borders is in the search registry and supports highlighting.
- Added `applyAnimationIntensity` in `useAppearanceSlice` and `data-animation-intensity` CSS rules in `src/index.css`: `subtle` shortens animation/transition durations, `off` disables non-essential animations and transitions, and `full` leaves the attribute unset.
- Tests cover the borders toggle, highlight, search entry, merge/sanitize behavior, slice border variables, startup animation attribute, and setting the attribute on change.
- CSS visual check: not run in a browser in this pass. Check the three animation modes and the Borders toggle in the running app.

## Files likely touched

- `src/types/index.ts`
- `src/store/utils.ts` (coordinate with WP 03 changes already in the file)
- `src/store/slices/useAppearanceSlice.ts`
- `src/index.css`
- `src/components/AppearanceTab.tsx`
- Tests: `src/components/__tests__/AppearanceTab.test.tsx`, store/slice tests, `typeGuards.test.ts`, possibly E2E theme checks.
- `docs/SETTINGS.md` (WP 05).
