# WP 02 — Settings Search and Highlighting

**Status:** Done (2026-12-30); archived (2026-12-30).
**Date:** 2026-12-29
**Main doc:** [README.md](./README.md)
**Depends on:** WP 01 (hidden controls must be gone from `SETTING_SECTIONS` first).

## Goal

1. Make Settings search results clean: no duplicate sections, and clicking a result keeps the target section open.
2. Make search able to highlight and scroll to every visible control on every tab.

## Part A — Settings search (`src/components/AppearanceSettingsPanel.tsx`)

### A1. No duplicate sections

Current code:

- `searchMatchesSection` (lines ~225–234) returns `true` when the section title/category matches **or** when any control in the section matches. Because of this, a matching control makes its section appear in **Sections** as well as the control appearing in **Controls**.
- `matchingSections` uses `searchMatchesSection`, so sections appear twice in the UI (as a section row and as the parent of a control row).

Required behavior:

- `Sections` matches only on the section's own `title` or `category` (case-insensitive substring). Remove the `searchMatchesControl(section).length > 0` fallback.
- Controls still match through `searchMatchesControl` and appear under **Controls** as they do now.
- Category searches keep their current behavior: typing a category name such as `layout` shows the category row and matches every section whose `category` is `layout`.
- The "No settings found" state must still show when `matchingSections`, `matchingCategories`, and `matchingControls` are all empty.

### A2. Fix result-click expansion

Current bug:

1. The user searches. `useEffect` on `searchQuery` (lines ~128–137) saves the current expanded sections in `priorExpandedRef` and expands all sections.
2. The user clicks a control result or section result. The click handler clears `searchQuery`, switches the tab, and calls `setExpandedSections(...)` to add the target section.
3. The `searchQuery` effect runs after the query becomes empty and restores `priorExpandedRef.current` over the top of the click handler's update. The target section collapses again.

Required behavior:

- Click a **control result**: switch to the control's category tab, restore the sections that were open before the search started, add (expand) the target section, and call `setHighlightedControl` as today. The target section stays open.
- Click a **section result**: switch to the section's category tab, restore pre-search sections, add (expand) the target section. It stays open.
- Clear the search with the X button (or empty the input): restore the sections that were open before the search started, as today.
- Click a **category result**: unchanged (clear search, switch tab, restore pre-search sections).
- Search again before the previous restore runs: do not lose or duplicate state. `priorExpandedRef` must still be captured once per search session.
- Keep the highlight timeout behavior (about 3 seconds) and scroll-to-control behavior.

Suggested approach (pick one, keep it simple):

- Track a pending expansion ref (section id) set by the click handlers. When the query becomes empty in the effect, combine `priorExpandedRef.current` with the pending section, then clear both refs. Or
- Skip the restore when the query is cleared by a result click, and instead set the combined set directly in the click handler after the restore. Avoid stale-closure set operations.

### A3. Do not change search memory

Decision #6: keep the search text, active tab, and expanded sections when the settings panel closes and reopens. The panel stays mounted and returns `null` when closed. Do not add a reset in `handleClose` or an unmount cleanup.

### A4. Tests for search

Add component tests in `src/components/__tests__/AppearanceSettingsPanel.test.tsx` (inspect existing mocks first):

- Search a control label that is unique to one section. Expect **Controls** to show it and **Sections** not to list its section unless the section title/category also matches the query.
- Click that control result. Expect the its section to be visibly rendered/expanded and the control highlighted (or its highlight prop true, depending on how ui primitives are mocked).
- Search a section title. Click the section result. Expect its section expanded.
- Search a term, open some sections first, then clear search. Expect the pre-search expanded set restored.
- Category search returns the category row and sections in that category as today.
- "No settings found" still shows for gibberish.

## Part B — Highlight every visible control

### Current state

- Highlighting works through a `highlightedControl: { sectionId, controlId } | null` prop passed from `AppearanceSettingsPanel` to each tab.
- `Toggle`, `Slider`, and `Dropdown` already accept `highlighted?: boolean` and show `ring-2 ring-gx-accent animate-pulse` plus `scrollIntoView` (see `src/components/ui/*.tsx`).
- Wired today: Layout 5, Indicators 7, Advanced 5, Vault 7 (total 24).
- Not wired at all: Appearance (0), Behavior (0).
- Partially wired: Layout (rest of controls), Indicators, Advanced (sliders in Background Effects).
- `ColorPalette` has no `highlighted` prop.
- `BehaviorTab` does not accept `highlightedControl`; `AppearanceSettingsPanel` does not pass it to `BehaviorTab`.
- `AppearanceTab` accepts `highlightedControl` but ignores it.

### Required behavior

Every visible control listed in every tab's `SETTING_SECTIONS` must respond to `highlightedControl`:

1. The tab receives `highlightedControl` and passes it to the right section/control.
2. The control's visual wrapper gets a clear highlight (same ring + pulse pattern as existing controls) and scrolls into view when highlighted becomes true.
3. Works for controls inside collapsed sections: clicking the search result first expands the section, then the control's `scrollIntoView` effect runs.
4. Highlight clears after the existing ~3-second timer in `AppearanceSettingsPanel` or when another result is clicked.

### Implementation tasks

1. **Panel wiring** (`src/components/AppearanceSettingsPanel.tsx`):
   - Pass `highlightedControl` to `BehaviorTab` (add the prop to `BehaviorTabProps` and use it).
   - Verify `AppearanceTab`, `LayoutTab`, `IndicatorsTab`, `VaultSettings`, `VaultRestorationSettings`, `VaultContextMenuSettings`, and `AdvancedTab` all receive it (they already do; check all render branches).
2. **UI primitive** (`src/components/ui/ColorPalette.tsx`):
   - Add `highlighted?: boolean`. Mirror `Dropdown`: a ref on the container, `scrollIntoView({ block: 'nearest', behavior: 'smooth' })` in an effect when highlighted, and ring classes on the palette wrapper. Do not highlight only the selected swatch.
   - Check `ColorPalette` tests in `src/components/ui/__tests__/` and add a highlight test.
3. **Appearance tab** (`src/components/AppearanceTab.tsx`):
   - Theme selector section `color-themes` / control `theme-select`: highlight the selected theme option/card or the theme grid container.
   - Accent `accent-color` / `choose-accent`: highlight the accent option grid/cards (including the `ColorPalette` for custom).
   - Themed elements `themed-elements` / `theme-backgrounds`, `theme-panels`, `theme-text`: highlight the matching toggle tile (`Toggle` or button card). WP 04 adds `theme-borders` later; use the same pattern so it is easy to wire.
   - Animations `animations` / `animation-style`: highlight the dropdown/section control.
   - Border radius `border-radius` / `corner-style`: highlight the corner option buttons.
4. **Behavior tab** (`src/components/BehaviorTab.tsx`):
   - Add `highlightedControl` prop and wire all 15 registry controls: drag opacity, drop animation duration, auto-pin, focus existing, configure shortcut button, bulk-action toggles, search debounce, sort toggles, element order dropdown, toolbar click action, sidebar toggle hotkey recorder, manager page hotkey recorder. Custom hotkey buttons need a ring wrapper and scroll-into-view.
5. **Layout tab** (`src/components/LayoutTab.tsx`):
   - Wire every remaining registry control after WP 01. Most are `Slider`/`Toggle`/`Dropdown` with existing `highlighted` support; some are custom rows/segmented buttons (tab density options, button size, collapse/expand layout, etc.). Add ring wrappers and scroll-into-view where needed. Consider a small shared wrapper/hook in `src/components/ui` to avoid 60 copies, but follow the existing pattern.
6. **Indicators tab** (`src/components/IndicatorsTab.tsx`):
   - Wire the missing controls: favicon source, favicon size, favicon fallback, audio display dropdown, vault indicator color (`ColorPalette`), etc.
7. **Advanced tab** (`src/components/AdvancedTab.tsx`):
   - Wire the two sliders in Background Effects (`settings-blur`, `settings-opacity`) using `Slider`'s `highlighted` prop.
8. **Vault tab** (`src/components/VaultSettings.tsx`):
   - Confirm all 7 controls visibly highlight (sync toggle, storage display, context menu save/unsave, restore pinned/muted/frozen). The storage display has a highlight variable but check that it renders a visible ring.
9. **Hidden/dead controls:** ensure none remain in registries after WP 01.

### Tests for highlighting

- Tab tests: extend existing `AppearanceTab.test.tsx`, `BehaviorTab.test.tsx`, `LayoutTab.test.tsx`, `IndicatorsTab.test.tsx`, `AdvancedTab.test.tsx`, `VaultSettings.test.tsx` with highlighted-control cases for previously uncovered controls.
- `ColorPalette` test for `highlighted` prop.
- `AppearanceSettingsPanel.test.tsx`: search result click highlights the correct control and switches tab.
- If practical, add a test that iterates each tab's `SETTING_SECTIONS` and checks each control id with a rendered highlight case; do not weaken existing assertions.

## Acceptance criteria

- Searching a control label shows it once under **Controls**; sections appear only when their own title/category matches.
- Clicking a control or section result expands and keeps open the target section and highlights the control (controls only).
- Clearing search restores pre-search open sections.
- Search memory stays as is (decision #6).
- Every visible control in all six tabs can be highlighted and scrolled into view from search.
- Unit tests, `npm run test:fail-only`, relevant E2E (`e2e/settings-ui.spec.ts`), and `npm run build` pass.
- No `as any`, `@ts-ignore`, or `@ts-expect-error`.

## Outcome

- Search: `searchMatchesSection` now matches only the section title or category. A control match shows only under **Controls**.
- Result clicks: `pendingExpansionRef` keeps the clicked section open after the query clears, while still restoring the sections that were open before the search. Category clicks still restore pre-search sections.
- Search memory is unchanged.
- Highlighting: all 117 visible controls across the six tabs can be highlighted and scrolled into view. Added `useHighlightScroll` for custom controls, wired `BehaviorTab`, completed Layout, Indicators, Advanced, and Vault, and added the `highlighted` prop to `ColorPalette`.
- Tests: added search dedupe, control/section click, clear-search restore, no-results, per-tab highlight tests, and `ColorPalette` highlight tests.

## Files likely touched

- `src/components/AppearanceSettingsPanel.tsx`
- `src/components/AppearanceTab.tsx`
- `src/components/BehaviorTab.tsx`
- `src/components/LayoutTab.tsx`
- `src/components/IndicatorsTab.tsx`
- `src/components/AdvancedTab.tsx`
- `src/components/VaultSettings.tsx`
- `src/components/ui/ColorPalette.tsx` (and possibly a new shared highlight wrapper in `src/components/ui/`)
- Tests: `src/components/__tests__/*`, `src/components/ui/__tests__/ColorPalette.test.tsx` (if present), `e2e/settings-ui.spec.ts`.
