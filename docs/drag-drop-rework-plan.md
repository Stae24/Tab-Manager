# Drag-and-drop rework plan for review

## Goal

Fix two user-reported problems at any spacing:

1. Dragging a tab **down out of a group** briefly moves it one row too far, past the tab below the group.
2. Dragging a tab **up into a group** requires extra distance before it enters.

User also asked to consider replacing the proximity gap entirely if a rework is better. The solution must work with very small `tabGap`, small `groupTabGap`, and compact tab density.

## Current symptoms and root causes

### 1. Proximity gap uses fixed sizes that do not scale

- `src/hooks/useProximityGap.ts:15-147`
  - `enterUp = max(tabGap + 6, 16px)` at lines 119-120
  - hysteresis `8px` at lines 123-127
  - only recalculates after pointer moves more than 2px at lines 98-100
- `src/constants.ts:203-207`
  - `PROXIMITY_THRESHOLD_UP_REM = 1`
  - `PROXIMITY_THRESHOLD_DOWN_REM = 1`
  - `PROXIMITY_HYSTERESIS_PX = 8`
  - `PROXIMITY_GAP_TOP_MARGIN_PX = 6`
  - `CONTAINER_SWITCH_COOLDOWN_MS = 150`

At `tabGap: 0` or `2`, these thresholds cover most nearby rows. At `tabGap: 16`, they block entry near a group border. The gap row is zero-height, but its hit area is much larger than the visible gap.

### 2. Split-second overshoot when leaving a group

- `src/components/Dashboard.tsx:335-351` calls `moveItemOptimistically(activeId, overId)` on every drag-over.
- `src/store/operations/moveItem.ts:58-130` (`calculateMoveTarget`) sets `targetIndex = over.index` at line 85.
- `src/store/operations/moveItem.ts:145-183` (`applyOptimisticMove`) removes the active item, then inserts at `targetIndex`.
- `src/store/slices/useTabSlice.ts:230-293` batches these moves with requestAnimationFrame.

Example:

- Root is `[Group(G1,G2), V]`.
- Drag `G2` down over `V`.
- First hover moves `G2` to root index 1: `[Group(G1), G2, V]`.
- Pointer is still over `V`, which is now root index 2.
- Next hover recalculates from `V.index = 2` and inserts `G2` after `V`: `[Group(G1), V, G2]`.

That is the transient one-row overshoot. It is an index re-application bug, not only a proximity-gap bug.

### 3. Extra distance entering a group

- `src/components/dnd/collisionDetection.ts:107-114` uses active-tab dead zone `Math.max(8, tabGap)`.
- `collisionDetection.ts:63-99` prefers seam gaps with 16px upward capture and `data-gap-expanded`.
- `useTabSlice.ts:263-273` blocks cross-container switches for 150ms.
- `Dashboard.tsx:345-349` skips optimistic moves only for `live-gap-*`.

Together, the pointer must move well inside the group before membership changes.

### 4. Existing tests miss transient bad targets

- `e2e/drag-drop.spec.ts`
  - Helpers: `sampleSeamDrag` near line 58, `startGroupBorderSampler` near 155, `startRootOrderSampler` near 276, `runSeamAndCrossGroupScenario` near 366.
  - Tests 59–77 cover drag basics, gaps, oscillation, and height.
  - Tests 78–82 at lines 1254–1628 cover group border entry/exit, root/group jitter, vault entry.
  - These tests mostly assert final order and geometric stats. They do not assert that the hover target matches the pointer at every frame. That is why the overshoot passed.

## Recommended design

### Approach: stable-layout midpoint insertion with one marker

Research pattern from Chrome Modern Web Guidance (`drag-and-drop` reorder guide), Julik Tarkhanov's drag-reordering article, and common sortable implementations:

- Keep the dragged item's slot stable during hover.
- Compute one insertion target from stable layout geometry and pointer midpoints.
- Show one insertion line.
- Apply the move once on drop.

This removes the layout feedback loop that causes:

- oscillation,
- transient height jumps,
- moving targets under the pointer,
- one-row overshoot.

### Resolver rules

Create a pure resolver module, for example `src/components/dnd/dragTarget.ts`, that takes pointer position and current panel layout.

For **tab drags**:

1. Determine the panel under the pointer.
2. Find whether pointer is inside an expanded group's visual bounds (header, body, padding, border).
3. If inside a group:
   - exclude the active tab,
   - target index = count of remaining group tabs whose vertical midpoint is above pointer,
   - top of first tab -> index 0,
   - below last tab -> append.
4. If at root level:
   - target index = count of non-active root items whose midpoint is above pointer,
   - use full group visual bounds for groups,
   - this resolves seams between group/tab and group/group even when `tabGap: 0`.
5. Collapsed group: treat as root item, do not insert inside.

For **group drags**:

- Reorder root items only.
- Use translated dragged group bounds or pointer against root row midpoints.
- Must support grabbing group header at top (existing test 62) and still swap at a sensible threshold. Reviewer should validate whether pointer-midpoint, active-rect-midpoint, or direction-aware leading edge is best.

For **seams**:

- Remove the special 16px seam hit zone.
- The root midpoint rule naturally resolves the seam between two groups.
- Pointer just below group bottom resolves to root index after that group and before the next item.

### Applying the target

- Add a store action that moves an item to an explicit target `{ panel, containerId, index }`.
- On drop, use the stored resolved target instead of recomputing from `overId`.
- Remove hover-time optimistic reorder for pointer drags.
- Remove proximity gap rows and proximity gap state from drag logic.
- Keep bottom zones, create-island zone, vault transfer, undo/history, keyboard handling.
- Render one insertion indicator from the resolved target. Keep compatible attributes where tests rely on them (`data-gap-expanded` or replace tests intentionally).
- Decide whether `disableProximityGap` setting is removed, hidden, or kept as a no-op. Reviewer should advise.

### Alternative if live preview is required

Keep siblings moving during drag, but use frozen pre-drag slot rectangles or CSS transforms and never recalculate targets from the moved DOM. This is more complex and still risks lag with nested groups. Marker-only stable layout is safer.

## Relevant files and lines

### Core drag logic

- `src/components/Dashboard.tsx`
  - collision detection setup: 110-116
  - `handleDragStart`: 296-332
  - `handleDragOver`: 335-351
  - `handleDragCancel`: 353-370
  - `handleDragEnd`: 372-650
  - live-gap drop branch: around 549
  - DndContext callbacks: 706-707
- `src/components/dnd/collisionDetection.ts`
  - gap helpers: 9-35
  - priority zones and gap capture: 57-99
  - active dead zone: 101-117
  - gap filtering/fallback: 120-137
- `src/store/operations/moveItem.ts`
  - `determineTargetPanel`: 36-56
  - `calculateMoveTarget`: 58-130
  - cross-container fix: 100-115
  - `applyOptimisticMove`: 145-183
  - `prepareOptimisticMove`: 186-223
- `src/store/slices/useTabSlice.ts`
  - interface action: 44
  - rAF state: 60
  - `moveItemOptimistically`: 230-283
  - `cancelOptimisticMove`: 285-291
- `src/constants.ts`
  - group gap constants: 83-87
  - proximity constants: 203-207

### Proximity gap and rows

- `src/hooks/useProximityGap.ts`: 15-147
- `src/components/DroppableGap.tsx`: 14-43
- `src/components/LivePanel.tsx`
  - panel droppables: 78-89
  - `rowItems` gap rows: 225-239
  - virtualizer: 243-257
- `src/components/VirtualizedLiveList.tsx`
  - synchronous remeasure: 71-85
  - rendered rows and padding: 138-162
- `src/components/VaultPanel.tsx`
  - panel droppables: 71-77
  - `rowItems` gap rows: 131-147
  - synchronous remeasure: 157-168
  - rendered vault rows: 226-250
- `src/components/Island.tsx`
  - group sortable node: 106-116
  - expanded group body: 566-587
  - collapsed group view: 590-610
- `src/components/TabCard.tsx`
  - sortable node: 78-82
- `src/components/SearchResultList.tsx`: 66-74
- `src/contexts/PointerPositionContext.tsx`
  - averages 3 pointer samples, so may add lag if reused for targeting; DndContext drag event delta is more direct.

### Existing tests to update or replace

- `e2e/drag-drop.spec.ts`
  - drag helpers: 58-360
  - test 62 header group reorder: 576
  - test 67 oscillation: 745
  - test 68 seam drop: 820
  - tests 70-74 matrix/seam/height: around 1000-1084
  - test 75 collapsed groups seam: 1085
  - test 76 upward seam: 1147
  - test 77 vault groups seam: 1196
  - tests 78-82 group border/root/group/vault: 1254-1628
- `src/components/__tests__/collisionDetection.test.ts`: 37-300, 15 tests mostly built around gap/dead-zone behavior
- `src/hooks/__tests__/useProximityGap.test.ts`: 31-500
- `src/components/__tests__/useProximityGap.test.ts`: memory leak tests
- `src/components/__tests__/DroppableGap.test.tsx`: 46+
- `src/components/__tests__/dndScaling.test.ts`: 31+, 260+
- `src/components/__tests__/Dashboard.dnd.test.tsx`
  - DnD integration: 235+
  - proximity gap drop handling: 636-700
- `src/store/slices/__tests__/useTabSlice.test.ts`
  - `moveItemOptimistically`: 376-620
  - cross-container oscillation test: 588-620
- `src/store/__tests__/raceConditions.test.ts`: 150-170
- `src/store/__tests__/useStore.test.ts`: 182-230
- `src/components/__tests__/VirtualizedLiveList.test.tsx`: 139+
- `src/components/__tests__/VaultPanel.test.tsx`, `LivePanel.test.tsx`: mock `DroppableGap`

## Test plan

### Unit tests for new resolver

Cover:

- root before/after midpoint,
- group entry at bottom border by 1px,
- group exit stays before next tab until crossing its midpoint,
- index insertion inside group between tabs,
- `tabGap` 0/2/4/8/16,
- `groupTabGap` 0/4/16,
- minified tabs, zero padding/border,
- collapsed group as root item,
- group drag reorder by header,
- active item excluded from midpoint count,
- 1px pointer sweep monotonic target changes,
- +/-1–3px jitter causes no target change.

### Store tests

- explicit target move inside container and across container boundary,
- moving down does not overshoot by one,
- repeated same target is a no-op,
- target removal/insertion index correctness.

### Frame-by-frame E2E

Add tests that record every animation frame:

- Group tab dragged down across bottom border: order/DOM target never moves past the tab below for a frame. It moves after only when pointer crosses that tab's midpoint.
- Root tab dragged up into group: crossing group bottom border by 1px targets group append. No extra distance.
- Pointer sweep over list with `tabGap: 0`, `groupTabGap: 0`, minified density: target index changes monotonically; no bounce.
- +/-1–3px jitter at seams and midpoints: zero order transitions and zero height change while hovering.
- Repeat for live and vault, consecutive groups, collapsed groups, header group reorder, seam between group and standalone tab, and 78–82 scenarios.
- Final drop still checks browser group/order, undo history, height change only after drop.

### Verification commands

- `npm run test:fail-only`
- targeted `xvfb-run -a npx playwright test e2e/drag-drop.spec.ts`
- `npm run build`

## Questions for the reviewer

1. Is stable-layout marker-only the right choice, or should live optimistic reorder be preserved with frozen slots?
2. Best rule for group (island) drag reorder when grabbing a group header near the top of a tall group?
3. Should the `disableProximityGap` setting be removed, kept as a no-op, or repurposed?
4. How should keyboard drags resolve targets if pointer-based targeting replaces collision-based targeting?
5. Should insertion indicator reuse `DroppableGap`/`data-gap-expanded` for test compatibility, or should tests move to new attributes?
6. Any scrolling/virtualization edge cases where DOM rows outside the rendered window need fallback root targeting?
