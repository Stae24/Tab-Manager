# Drag-and-Drop Rework (Live Preview)

> **Status:** Archived (2026-12-30). Implemented and verified; moved from `docs/` to `docs/old/` for history.

## Status

Implemented and verified.

Verification:
- `npm run test:fail-only` (clean)
- `npx tsc --noEmit` (clean)
- `npm run build` (clean)
- `xvfb-run -a npx playwright test e2e/drag-drop.spec.ts e2e/undo-redo.spec.ts` (67 passed: 58 drag-drop + 9 undo-redo)
- `npx vitest run src/components/__tests__/dragTarget.test.ts` (47 tests)

## Goal

Fix the original drag-and-drop problems at every setting: tab gap, group tab gap, density, compact headers, custom padding, `uiScale` extremes, virtualization, and vault.

1. Dragging a tab down out of a group must not overshoot the tab below the group.
2. Dragging a tab up into a group must not need extra distance.
3. Dragging must show a live reorder preview of the list itself, with no frozen layout and no line indicator.
4. All hit distances must come from the list geometry that is actually drawn, never from fixed thresholds.

## Architecture

### 1. Live Preview Model

- `handleDragStart` captures `preDragSnapshot` (`islands`, `vault`) and `ActiveDragInfo { kind, id, sourcePanel, rootId, isPointer }`.
- Pointer drags never move items in the store during the drag.
- The resolver produces a `DragTarget { panel, containerId, index, zone? }`, where `index` is the post-removal insertion index.
- `buildDragPreview(islands, vault, active, target)` removes the active item from the pre-drag snapshot and inserts it at the target slot. Cross-panel drags append to the destination root and convert the item shape for display.
- `Dashboard` renders the preview arrays in `LivePanel` and `VaultPanel`; `DragOverlay` draws the grabbed card under the pointer. The active item in the list is a translucent placeholder at the target slot.
- On drop, the target is applied to the pre-drag snapshot (`applyDragTargetToLive` / `applyDragTargetToVault`), then converted to flat Chrome indexes and command payloads.
- Drop reuses the previewed target unless the pointer moved since the last update. A static pointer plus preview reflow can never change the drop slot.

### 2. Dynamic Target Resolver (`src/components/dnd/dragTarget.ts`)

All geometry is read from the DOM as currently drawn (the committed preview) in viewport pixels (`clientX/clientY` against `getBoundingClientRect()`). No fixed pixel thresholds are used except the zero-gap seam band.

Priority order for tab drags:

1. **Zones**
   - `create-island-dropzone` for live tab drags → root append with `zone: 'create-island'`.
   - `live-bottom` / `vault-bottom` → root append with `zone: 'bottom'`.
2. **Cross-panel**: pointer in the other panel → append to that panel's root.
3. **Zero-gap seam between consecutive expanded groups**: if `next.top - current.bottom <= 0.75`, a ±2px band around their shared border resolves to the root slot before `next`. This keeps touching groups reachable when `tabGap: 0`.
4. **Inside an expanded group's tab area**:
   - If the pointer is in the header area above the first tab, return the root slot before the group. This prevents a preview tab that leaves a group from re-entering when the group shrinks upward under a stationary pointer, and keeps seam drops stable.
   - Otherwise count remaining tab midpoints above the pointer. The bottom border/padding appends immediately.
   - Collapsed groups are opaque root items.
5. **Root level**: remaining root rows exclude the active root item (a nested active tab keeps its group). Pick the first rendered remaining row whose midpoint is below the pointer; otherwise insert after the last rendered remaining row. Rendered rows map to the full snapshot order, so virtualization stays clamped.
6. **Outside both panels** → `null`.

Island drags use root slots only: inside a target root item, insert before or after it by the original drag direction; otherwise use the root midpoint rule.

Keyboard drags use `resolveKeyboardDragTarget` from `over.id`.

### 3. Pointer Pipeline

- Window `pointermove` (capture) updates the raw pointer; one `requestAnimationFrame` per burst resolves against the committed preview.
- Scroll and resize schedule a forced recompute with the last pointer.
- `useLayoutEffect` stores the committed preview in a ref so geometry reads match what the user sees.
- Target/state updates only when the resolved target changes.
- Drag session token guards overlapping drags: an older `handleDragEnd` finishing late cannot clear a newer drag's snapshot or preview.

### 4. Preview Retention and Store Sync

- After a live move command succeeds, the preview stays visible until `islandsStructureMatches(useStore.getState().islands, nextIslands)` is true (or an 800ms fallback), then clears.
- The active tab's pending operation is released before that wait so the store can refresh.
- `useTabSync` syncs live tabs when the last pending operation ends, because `REFRESH_TABS` messages that arrive during the lock are dropped by `syncLiveTabs`.
- Command payload indexes:
  - `fromIndex = computeLiveFlatIndex(snapshot.islands, activeId)`
  - `toIndex = computeLiveFlatIndex(nextIslands, activeId)`
  - `fromGroupId` / `toGroupId` from snapshot/target containers (`root` → `-1`).
  - Island moves use `computeLiveIslandFlatIndex`.
- Same-container same-index drops are skipped (no empty history entries).

### 5. Rendering Rules

- `DragModeContext` suppresses `useSortable` transforms for pointer drags (`isPointerDragging && !isOverlay`), so rows never translate during preview.
- Keyboard sorting transforms stay intact.
- Row measurement updates when preview arrays change; `VirtualizedLiveList` and `VaultPanel` render preview rows with the same attributes (`data-root-item-id`, `data-tab-id`, `data-island-id`).
- `DropIndicator` and its geometry helper were removed.

### 6. Data Attributes

- Panel scroll containers: `data-drop-scroll="live" | "vault"`.
- Root row wrappers: `data-root-item-id={item.id}`.
- Group visual outer wrapper: `data-island-id={island.id}` (not on overlay) and `data-collapsed`.
- Tab visual outer wrapper: `data-tab-id={tab.id}` (not on overlay).

## Tests and Coverage

E2E (`e2e/drag-drop.spec.ts`, tests 59–106) read the live preview DOM and assert preview target, geometry, order, and final Chrome/vault result:

- Basic moves, group reorder, cross-panel live↔vault, create-island zone, Escape cancel.
- Gap matrix `tabGap` 0/8/16, `groupTabGap` 0/16, minified/compact/spacious density, compact headers, custom padding.
- Seam drags between consecutive expanded and collapsed groups with height/transition stability checks.
- Border entry and exit with jitter; frame sweeps; 1px monotonic sweep with minified density and zero gaps.
- Sortable transform suppression.
- Scroll recompute and virtualization for live and vault.
- `uiScale` 0.5 and 2.0 using scaled viewport geometry.
- Compact density + compact headers + custom padding + zero tab gap + max group gap (also covers preview retention and store sync).
- Cross-panel restore and live group move to empty vault and back.

Unit (`src/components/__tests__/dragTarget.test.ts`): resolver priorities, header rule, bottom-border entry, exit without overshoot, seam band, virtualization clamps, island direction rule, keyboard targets, preview building, flat indexes, and live-preview layout simulations.

## Removed Legacy Code

- Proximity gap hook/components/tests and fixed px thresholds.
- Optimistic hover-time move logic.
- Frozen-layout insertion indicator (`DropIndicator`, indicator geometry helpers/tests).
