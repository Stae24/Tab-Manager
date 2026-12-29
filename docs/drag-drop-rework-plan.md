# Drag-and-Drop Rework Plan (Revised, Ready for Implementation)

## Status

Implemented and verified. All 8 blocking findings and the smaller cleanup notes are resolved below. This document is the implementation contract.

Verification: `npm run test:fail-only` (clean), `npx tsc --noEmit` (clean), `npm run build` (clean), `xvfb-run -a npx playwright test e2e/drag-drop.spec.ts e2e/undo-redo.spec.ts` (67 passed: 58 drag-drop + 9 undo-redo).

Settings and edge coverage added in tests 100-106: compact density, compact group headers, custom tab/header padding, zero and maximum gaps, `uiScale` 0.5 and 2.0, keyboard drag, virtualized live and vault lists, vault group reorder, vault tab entry at a group bottom border, and live group transfer to an empty vault and back.

## Goal

Fix two user-reported problems at any spacing (`tabGap: 0..16`, `groupTabGap: 0..16`, compact/minified density, any `uiScale`):

1. Dragging a tab **down out of a group** briefly moves it one row too far, past the tab below the group.
2. Dragging a tab **up into a group** requires extra distance before it enters.

Replace the proximity gap system and hover-time optimistic reordering with a **stable-layout, pointer-position insertion resolver** and **one global insertion indicator**.

---

## Root Causes (Confirmed in Codebase)

1. **Oversized fixed proximity-gap thresholds**
   - `src/hooks/useProximityGap.ts:119-127` uses `enterUp = max(tabGap + 6, 16px)` and `8px` hysteresis, recalculated only after >2px pointer movement (lines 98-100).
   - `src/constants.ts:203-207` defines fixed rem/px thresholds and `CONTAINER_SWITCH_COOLDOWN_MS = 150`.
2. **Split-second overshoot from hover-time index re-application**
   - `Dashboard.tsx:335-351` calls `moveItemOptimistically(activeId, overId)` on every drag-over.
   - `moveItem.ts:85` uses `targetIndex = over.index`; `applyOptimisticMove` removes the active item then inserts at `targetIndex` (pre-removal index).
   - Example: `G2` from `[Group(G1,G2), V]` over `V` moves to index 1 (`[Group(G1), G2, V]`); next frame `V` is index 2, so it inserts at 2 (`[Group(G1), V, G2]`).
3. **Extra distance to enter a group**
   - Active-tab dead zone (`collisionDetection.ts:104-116`), seam capture (lines 63-99), and 150ms container-switch cooldown (`useTabSlice.ts:263-273`).
4. **Wrong undo/rollback `fromIndex`**
   - `Dashboard.tsx` stores `dragStartInfo.index` from `findItemInList`, which is a group-local/root index, not a flat Chrome tab index.
5. **Tests miss transient frames**
   - `e2e/drag-drop.spec.ts` asserts final order and aggregate geometry, not per-frame target monotonicity.

---

## Finalized Design Decisions

### 1. Stable-Layout Marker-Only Architecture

- Freeze list layout, row offsets, and container heights during pointer drags.
- Never call `moveItemOptimistically` on drag-over (for pointer or keyboard).
- Compute one `DragTarget { panel, containerId, index }` from pointer viewport coordinates and live DOM geometry.
- Render one global insertion indicator from that target.
- Apply the move once on drop from `preDragSnapshot.current` + the resolved target. Never recompute from `over.id` for pointer drags.
- Rewrite both Live and Vault drop paths from the snapshot:
  - Vault→Vault: `applyDragTargetToVault(snapshot.vault, activeId, target)` then `reorderVault(newVault)`.
  - Live→Live: `applyDragTargetToLive(snapshot.islands, activeId, target)`, then compute flat `toIndex` from the resulting islands and `fromIndex` from the snapshot.
  - Live→Vault: restricted to append (`moveToVault(activeId)`).
  - Vault→Live: restricted to append (`restoreFromVault(activeId)`); change `calculateInsertionIndex()` to return `currentWindowTabs.length` so the indicator's "end of live list" is always truthful.

### 2. Suppress `useSortable` Sibling Transforms for Pointer Drags Only

- Add `src/components/dnd/DragModeContext.tsx` with `isPointerDragging` (set by Dashboard from `activeDragRef.current.isPointer`).
- In `TabCard.tsx` and `Island.tsx`: when `isPointerDragging && !isOverlay`, set `transform: undefined` and `transition: undefined`. Keep `DragOverlay`, keyboard sorting transforms, and `useSortable` hooks intact.
- Active card keeps `dragOpacity`.

### 3. Pure Resolver Module `src/components/dnd/dragTarget.ts`

```ts
export type DragPanel = 'live' | 'vault';
export type DragItemKind = 'tab' | 'island';

export interface DragTarget {
  panel: DragPanel;
  containerId: UniversalId | 'root';
  index: number; // post-removal insertion index
  zone?: 'create-island' | 'bottom';
}

export interface ActiveDragInfo {
  kind: DragItemKind;
  id: string;
  sourcePanel: DragPanel;
  rootId: string; // active id at root, or owning group id for nested tabs
}
```

**Coordinate space**: always viewport pixels (`clientX/clientY`) against `getBoundingClientRect()`. Never mix `clientY` with unscaled offsets. This automatically handles `uiScale` (scaled DOM rects) and virtualizer `translateY`.

**Remaining-root identity**: exclude an active root item only when `active.id === active.rootId` (root tab or island). A nested active tab keeps its group in the root list. `rootId` is the group id for nested tabs.

**Tab drags (same panel), in priority order:**

1. **Zones**
   - `create-island-dropzone` rect + live tab drag → `{ panel: 'live', containerId: 'root', index: remainingRoot.length, zone: 'create-island' }`.
   - `live-bottom` / `vault-bottom` rect → root append with `zone: 'bottom'`.
2. **Cross-panel**: pointer over the other panel → root append in that panel (`index = destinationRoot.length`). No mid-list cross-panel insertion; indicator shows the end slot. This matches `moveToVault`/`restoreFromVault`.
3. **Zero-gap seam between consecutive expanded groups** (fixes review finding #2):
   - For each consecutive rendered pair where both are expanded islands and `next.top - cur.bottom <= 0.75`:
   - If `|pointerY - boundary| <= 2px` and pointer x is inside `cur` → root target between them (`index = remaining root index of next.id`).
   - Runs before group-interior targeting so test 72 (`tabGap: 0`) stays reachable. Entering group content beyond the 2px border band is still immediate.
4. **Inside an expanded group** (pointer y in `[top, bottom)` and x in `[left, right]`):
   - `remainingTabs = group.tabs` excluding active tab id.
   - `index = count of remainingTabs whose vertical midpoint is above pointerY`.
   - Bottom border/padding → append at `remainingTabs.length` immediately (fixes review finding #1: crossing bottom border by 1px targets append; no dead zone, no 16px seam).
   - Collapsed groups are opaque root items; never insert inside.
5. **Root level** (including pointer in gaps or over root tabs):
   - Rendered root entries exclude active root item (`active.id === active.rootId`).
   - Map each rendered item to its full remaining index using snapshot `rootIds`.
   - If `pointerY < item.midpointY` for the first time → insert at that item's remaining index.
   - If below all rendered midpoints → `lastRenderedRemainingIndex + 1` (virtualization clamp; never 0).
   - Pointer above first rendered row → first rendered row's remaining index (works when scrolled).
   - Wait: tests 79/80/81 jitter around a tab center; midpoint rule would clarify. Use `pointerY > midpointY` to count items above. Tests target lower halves (`25%` below center) with jitter inside that half so midpoints are never crossed.
6. **No pointer inside any panel** (divider/outside) → `null` target. `over === null` does not cancel pointer drags; the pointer target controls the drop.

**Island (group) drags:**

- Root targets only; never insert into a group.
- If pointer is inside a non-active root item's visual bounds: insert before/after that root item based on direction (array-move slot):
  - `activeRootFullIndex < targetRootFullIndex` → insert after (`targetRemainingIndex + 1`).
  - else → insert before (`targetRemainingIndex`).
  - This preserves header-grab reorder (test 62) even for tall groups whose midpoint is far below the header.
- Otherwise (gap/header/empty): same root midpoint + virtualization clamp as tabs.

**Keyboard drags**:

- Detect with `event.activatorEvent instanceof KeyboardEvent` (or `event.activatorEvent?.type.startsWith('key')`).
- For keyboard only, resolve `onDragEnd` from `over.id` via `resolveKeyboardDragTarget(snapshot, active, overId)`:
  - Zone ids handled first.
  - Cross-panel ids → append in that panel.
  - Over a root/nested tab → array-move slot in the over tab's container (same container uses active index; cross container uses root direction).
  - Over a collapsed group → root slot.
  - Over an expanded group → append to that group (unless it is the active container → no-op).
- Pointer drags never use `over.id` for positioning.

### 4. Pointer Sampling Pipeline (fixes review finding #3)

- `handleDragStart`: capture `preDragSnapshot`, build `ActiveDragInfo`, set `isPointer`; add pending operation.
- For pointer drags only:
  - Keep raw pointer in a ref updated by window `pointermove` (capture phase); read `clientX/clientY`, never the 3-sample average context.
  - Schedule one `requestAnimationFrame` per burst; recompute target and indicator inside the rAF.
  - Listen for window `scroll` (capture, covers auto-scroll of panel) and `resize`; schedule recompute using the last pointer.
  - Store latest target in `dragTargetRef` and React state only when target/indicator changed.
- `handleDragEnd` for pointer drags calls `updateDragTarget()` synchronously once before reading `dragTargetRef.current`, so a drop never uses a stale frame.
- Clear target/indicator/pointer/rAF/listeners/snapshot on drag start, cancel, end, and error/unmount.
- `handleDragCancel` restores the snapshot, removes pending operation, clears refs/state.

### 5. Flat Browser Indexes & Drop Payloads (fixes review finding #5)

- Add pure helpers:
  - `applyDragTargetToLive(islands, activeId, target)` / `applyDragTargetToVault(vault, activeId, target)` — deep-clone groups, remove active, insert at post-removal target.index.
  - `computeLiveFlatIndex(islands, tabId)` — flat Chrome tab index across root tabs and group tabs.
  - `computeLiveIslandFlatIndex(islands, islandId)` — flat index of a group's first tab.
- `fromIndex` = snapshot flat index:
  - tab: `computeLiveFlatIndex(snapshot.islands, activeId)`
  - island: `computeLiveIslandFlatIndex(snapshot.islands, activeId)`
- `toIndex` = flat index in the islands returned by `applyDragTargetToLive`.
- `fromGroupId` = snapshot container (`root` → `-1`, group → `parseNumericId(containerId)`); `toGroupId` = target container (`root` → `-1`, group → numeric id).
- Window id from snapshot tab/group first tab.
- Skip no-op moves when same container and `target.index === found.index` (prevents empty history entries).
- Remove `dragStartInfo` state; compute everything from snapshot at drop.
- Undo/rollback now use correct flat `fromIndex`/`fromGroupId`.

### 6. Global Insertion Indicator Under `uiScale` (fixes review finding #6)

- Add `src/components/dnd/DropIndicator.tsx`, rendered once by `Dashboard`, portaled to `document.body` with `position: fixed` and viewport coordinates from `getDropIndicatorRect(geometry, active, target)`.
- Attributes:
  - `data-testid="drop-indicator"`
  - `data-target-panel`
  - `data-target-container`
  - `data-target-index`
  - `data-target-zone`
- Geometry:
  - Root target: between prev/next remaining rendered root item visual rects → `y = (prev.bottom + next.top) / 2`; first item → `next.top - 1`; end → `prev.bottom + 1`; horizontal bounds from row rects.
  - Group target: between remaining tabs at target.index → `y = (prev.bottom + next.top) / 2`; header/index 0 → `next.top - 1`; append → `prev.bottom + 1`.
  - Create-island zone → no indicator.
  - Indicator hidden/clamped if target or geometry is null; listens to scroll/resize via recompute.
- Single instance; no per-panel indicator components.

### 7. DOM Data Attributes & Virtualization (fixes review finding #7)

- Panel scroll containers: `data-drop-scroll="live" | "vault"`.
- Root row wrappers (VirtualizedLiveList / VaultPanel): `data-root-item-id={item.id}`.
- Group visual outer wrapper (Island): `data-island-id={island.id}` (not on overlay) and `data-collapsed="true"|"false"`.
- Tab visual outer wrapper (TabCard): `data-tab-id={tab.id}` (not on overlay).
- Resolver reads only rendered rows from DOM and maps them to full snapshot root order. Group tabs are fully rendered (not virtualized).
- Virtualization clamping: above first rendered → first rendered remaining index; below last rendered → last rendered remaining index + 1. Never jump to 0.
- Recompute on scroll (capture), resize, and auto-scroll events.

### 8. Collision Detection Simplification

- Remove proximity gap/seam/dead-zone logic from `collisionDetection.ts`.
- Keep priority bottom zones and `closestCorners` for dnd-kit keyboard/over visuals.
- Dashboard `onDragOver` removed for pointer drags; no optimistic moves.
- Remove `useProximityGap`, `DroppableGap`, gap row types, gap constants, `CONTAINER_SWITCH_COOLDOWN_MS`, `moveItemOptimistically`, `cancelOptimisticMove`, `moveItem.ts` (no remaining callers).
- Remove `PointerPositionProvider` wrapper from Dashboard (raw pointer ref replaces it).
- `disableProximityGap` toggle removed from AdvancedTab; keep `disableProximityGap?: boolean` on `AppearanceSettings` marked `@deprecated` for saved-setting compatibility. Remove default from `defaultAppearanceSettings`.

---

## Test Plan

### Unit tests `src/components/__tests__/dragTarget.test.ts`
- Root before/after midpoint, active item exclusion, nested active keeps group in root.
- Group entry at bottom border by 1px → group append immediately (tabGap 0/2/8/16; minified/compact; groupTabGap 0/16).
- Group exit: below bottom border stays before next root item until next item's midpoint is crossed.
- Index inside group between tabs; collapsed group opaque.
- Zero-gap consecutive expanded groups: seam band ±2px resolves to root slot between them; outside band enters group.
- Island drag header over tall group (test 62 direction rule) and gaps.
- Virtualization clamps above first/below last rendered row.
- 1px pointer sweep monotonic; ±1–3px jitter away from midpoints yields 0 target changes.
- `uiScale` simulated via scaled rects with unscaled pointer coords.
- `applyDragTargetToLive`/`Vault`: same container, cross container, root↔group, vault↔vault, repeated same target, no overshoot moving down.
- `computeLiveFlatIndex` / `computeLiveIslandFlatIndex` vs Chrome post-removal indices.
- `resolveKeyboardDragTarget`: root tab over root tab (down/up), into group, over collapsed group, over expanded group, bottom zones, cross-panel, same id no-op.
- `getDropIndicatorRect`: root neighbors, group neighbors, append, scrolled/clamped rows.
- `DropIndicator.test.tsx`: attributes, portal, hidden when null/create-island.

### Updated unit tests
- `collisionDetection.test.ts`: priority zones + closestCorners only.
- `Dashboard.dnd.test.tsx`: keyboard drag drop tests via over.id; pointer resolver mocked/ignored on DragOver; no optimistic calls.
- Remove `DroppableGap.test.tsx`, `useProximityGap.test.ts` (both), `dndScaling.test.ts`, replace with dragTarget scaling tests.
- Update `useTabSlice.test.ts`, `raceConditions.test.ts`, `useStore.test.ts` to remove optimistic move suites.
- Remove DroppableGap mocks/ gap-row tests in LivePanel/VirtualizedLiveList/VaultPanel tests.
- AdvancedTab test remove Disable Proximity Gap toggle assertion.

### E2E `e2e/drag-drop.spec.ts`
- Migrate seam indicator sampling to `[data-testid="drop-indicator"]` and attributes.
- Tests 59/79/80/81: move pointer to lower quarter of target tab so midpoint insertion is deterministic; same assertions on order/heights/groups.
- Tests 60/62/63-65/67-78/82: keep behavior; group drag test 62 verified by island direction rule.
- Add frame-by-frame tests (rAF sampling of indicator attributes):
  1. Group tab dragged down out of group over next root tab: target never passes next tab for even one frame; becomes after next tab only after crossing its midpoint; no row transforms/height change during drag.
  2. Root tab dragged up into group: target becomes group append immediately when pointer crosses group bottom border (and stays for ±1–2px jitter); minimum distances at tabGap 0 / minified density.
  3. 1px pointer sweep with tabGap 0, groupTabGap 0, minified: monotonic insertion ordinals, zero bounce.
  4. Sibling rows do not translate and list height does not change while pointer drag is active (sample inline transform and rects each frame).
  5. Drop verifies Chrome order/group, vault persistence, undo/history, and height change only after drop.
  6. Cross-panel drags show indicator at destination root end and persist/restore at end.
  7. Zero-gap seam between consecutive expanded groups reachable; seam band works.
- Keep tests 78–82 green with pointer points away from midpoints.

### Verification commands
- `npm run test:fail-only`
- `xvfb-run -a npx playwright test e2e/drag-drop.spec.ts`
- `npm run build`

---

## Files

### Add
- `src/components/dnd/dragTarget.ts`
- `src/components/dnd/DropIndicator.tsx`
- `src/components/dnd/DragModeContext.tsx`
- `src/components/__tests__/dragTarget.test.ts`
- `src/components/__tests__/DropIndicator.test.tsx`
- `src/components/__tests__/DragModeContext.test.tsx` (optional simple)

### Modify
- `src/components/Dashboard.tsx`
- `src/components/TabCard.tsx`, `src/components/Island.tsx`
- `src/components/LivePanel.tsx`, `src/components/VirtualizedLiveList.tsx`, `src/components/VaultPanel.tsx`
- `src/components/AdvancedTab.tsx`
- `src/components/dnd/collisionDetection.ts`
- `src/types/index.ts`
- `src/constants.ts`
- `src/store/slices/useTabSlice.ts`, remove `src/store/slices/useVaultSlice.ts` `calculateInsertionIndex` append
- `src/store/utils.ts`
- tests listed above
- `e2e/drag-drop.spec.ts`

### Remove
- `src/hooks/useProximityGap.ts`
- `src/components/DroppableGap.tsx`
- `src/hooks/__tests__/useProximityGap.test.ts`
- `src/components/__tests__/useProximityGap.test.ts`
- `src/components/__tests__/DroppableGap.test.tsx`
- `src/components/__tests__/dndScaling.test.ts`
- `src/store/operations/moveItem.ts`
- `src/contexts/PointerPositionContext.tsx` and its test (no callers left)

### Open items resolved from review
1. Jitter vs 1px entry: pure geometry, no hysteresis; tests jitter away from thresholds; zero-gap seam band documented.
2. Zero-gap seam: 2px band between consecutive expanded groups.
3. Pointer pipeline: pointermove + scroll/resize rAF, sync final resolve, clear on all exits.
4. Cross-panel: restricted to root append end, indicator truthful, restore appends end.
5. `fromIndex`: flat snapshot helper for tab and island, used for fromIndex and undo.
6. Indicator: body portal with viewport geometry, one instance.
7. Recompute on scroll/resize/auto-scroll; virtualization clamps mapped to snapshot.
8. Sortable transforms suppressed only for pointer drags via context.
