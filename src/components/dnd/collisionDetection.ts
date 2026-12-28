import { CollisionDetection, closestCorners } from '@dnd-kit/core';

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

export const createCollisionDetection = (
  pointerPriorityZones: string[],
  getGapTopPadding: () => number = () => 0
): CollisionDetection => {
  const zoneSet = new Set(pointerPriorityZones);

  return (args) => {
    const { droppableRects, droppableContainers, pointerCoordinates } = args;
    const containerById = new Map(
      (droppableContainers ?? []).map((container) => [container.id, container])
    );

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
