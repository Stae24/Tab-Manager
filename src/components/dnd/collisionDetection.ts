import { CollisionDetection, closestCorners } from '@dnd-kit/core';
import {
  BASE_FONT_SIZE,
  PROXIMITY_GAP_TOP_MARGIN_PX,
  PROXIMITY_THRESHOLD_DOWN_REM,
  PROXIMITY_THRESHOLD_UP_REM,
} from '../../constants';

const isGapDroppableId = (id: string | number): boolean => {
  const idStr = String(id);
  return idStr.startsWith('live-gap-') || idStr.startsWith('vault-gap-');
};

const isGapContainerActive = (
  container: { id: string | number; node?: { current?: HTMLElement | null } } | undefined,
  rect: { height: number } | undefined
): boolean => {
  if (!rect) return false;
  const el = container?.node?.current;
  if (el?.getAttribute('data-gap-expanded') === 'true') return true;
  if (el?.getAttribute('data-gap-expanded') === 'false') return false;
  return rect.height > 1;
};

type CollisionArgs = Parameters<CollisionDetection>[0];

const isTabDrag = (active: CollisionArgs['active'] | undefined): boolean => {
  const data = active?.data?.current as { type?: unknown } | undefined;
  return data?.type === 'tab';
};

const isCrossPanelGapDrag = (gapId: string, activeId: string): boolean => {
  if (gapId.startsWith('live-gap-') && activeId.startsWith('vault-')) return true;
  if (gapId.startsWith('vault-gap-') && activeId.startsWith('live-')) return true;
  return false;
};

export const createCollisionDetection = (
  pointerPriorityZones: string[],
  getGapTopPadding: () => number = () => 0,
  isProximityGapDisabled: () => boolean = () => false
): CollisionDetection => {
  const zoneSet = new Set(pointerPriorityZones);

  return (args) => {
    const { active, droppableRects, droppableContainers, pointerCoordinates } = args;
    const containerById = new Map(
      (droppableContainers ?? []).map((container) => [container.id, container])
    );
    const activeIdStr = active ? String(active.id) : '';
    const activeIsTab = isTabDrag(active);

    if (pointerCoordinates) {
      const { x, y } = pointerCoordinates;

      for (const zoneId of zoneSet) {
        const rect = droppableRects.get(zoneId);
        if (rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          return [{ id: zoneId, data: { value: 0 } }];
        }
      }

      // If pointer is inside an actively expanded proximity gap seam (including the previous
      // row's paddingBottom above rect.top and a small margin below rect.top), prefer it directly.
      const gapTopPadding = Math.max(8, getGapTopPadding());
      const gapBottomPadding = 8;
      for (const [id, rect] of droppableRects.entries()) {
        if (!isGapDroppableId(id)) continue;
        const container = containerById.get(id);
        if (!isGapContainerActive(container, rect)) continue;

        const hitTop = rect.top - gapTopPadding;
        const hitBottom = Math.max(rect.bottom, rect.top + gapBottomPadding);
        if (x >= rect.left && x <= rect.right && y >= hitTop && y <= hitBottom) {
          return [{ id, data: { value: 0 } }];
        }
      }

      const tabGap = Math.max(0, getGapTopPadding());

      // A tab drag can enter the seam before useProximityGap flips data-gap-expanded to true
      // on the next render. Prefer the gap geometrically so upward seam drags do not briefly
      // retarget the neighboring group.
      if (activeIsTab && !isProximityGapDisabled()) {
        const seamUp = Math.max(
          tabGap + PROXIMITY_GAP_TOP_MARGIN_PX,
          PROXIMITY_THRESHOLD_UP_REM * BASE_FONT_SIZE
        );
        const seamDown = PROXIMITY_THRESHOLD_DOWN_REM * BASE_FONT_SIZE;
        for (const [id, rect] of droppableRects.entries()) {
          if (!isGapDroppableId(id)) continue;
          const gapIdStr = String(id);
          if (isCrossPanelGapDrag(gapIdStr, activeIdStr)) continue;
          if (x < rect.left || x > rect.right) continue;
          if (y < rect.top - seamUp || y > rect.top + seamDown) continue;
          return [{ id, data: { value: 0 } }];
        }
      }

      // Keep the dragged tab as the drop target while the pointer is inside its own layout
      // slot or a small dead zone around it. Optimistic moves shift rows under the pointer;
      // without this zone a 1-2px jitter near a group bottom border flips the insertion
      // index back and forth on every pointer update.
      if (activeIsTab && active) {
        const activeRect = droppableRects.get(active.id);
        if (activeRect) {
          const selfMargin = Math.max(8, tabGap);
          if (
            x >= activeRect.left &&
            x <= activeRect.right &&
            y >= activeRect.top - selfMargin &&
            y <= activeRect.bottom + selfMargin
          ) {
            return [{ id: active.id, data: { value: 0 } }];
          }
        }
      }
    }

    // Ignore inactive proximity gap droppables so they never hijack closestCorners
    if (droppableContainers && droppableContainers.length > 0) {
      const filteredContainers = droppableContainers.filter((container) => {
        if (!isGapDroppableId(container.id)) return true;
        const rect = droppableRects.get(container.id);
        return isGapContainerActive(container, rect);
      });

      if (filteredContainers.length !== droppableContainers.length) {
        return closestCorners({
          ...args,
          droppableContainers: filteredContainers,
        });
      }
    }

    return closestCorners(args);
  };
};
