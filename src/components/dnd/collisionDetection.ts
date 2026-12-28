import { CollisionDetection, closestCorners } from '@dnd-kit/core';

const isGapDroppableId = (id: string | number): boolean => {
  const idStr = String(id);
  return idStr.startsWith('live-gap-') || idStr.startsWith('vault-gap-');
};

export const createCollisionDetection = (
  pointerPriorityZones: string[],
  getGapTopPadding: () => number = () => 0
): CollisionDetection => {
  const zoneSet = new Set(pointerPriorityZones);

  return (args) => {
    const { droppableRects, droppableContainers, pointerCoordinates } = args;

    if (pointerCoordinates) {
      const { x, y } = pointerCoordinates;

      for (const zoneId of zoneSet) {
        const rect = droppableRects.get(zoneId);
        if (rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          return [{ id: zoneId, data: { value: 0 } }];
        }
      }

      // If pointer is inside an actively expanded proximity gap (including the tabGap seam directly
      // above it from the previous row's paddingBottom), prefer it directly.
      const gapTopPadding = Math.max(0, getGapTopPadding());
      for (const [id, rect] of droppableRects.entries()) {
        if (
          isGapDroppableId(id) &&
          rect.height > 1 &&
          x >= rect.left &&
          x <= rect.right &&
          y >= rect.top - gapTopPadding &&
          y <= rect.bottom
        ) {
          return [{ id, data: { value: 0 } }];
        }
      }
    }

    // Ignore collapsed (0px) proximity gap droppables so they never hijack closestCorners
    if (droppableContainers && droppableContainers.length > 0) {
      const filteredContainers = droppableContainers.filter((container) => {
        if (!isGapDroppableId(container.id)) return true;
        const rect = droppableRects.get(container.id);
        return rect != null && rect.height > 1;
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
