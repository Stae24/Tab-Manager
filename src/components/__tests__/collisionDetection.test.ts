import { describe, it, expect, vi, beforeEach } from 'vitest';

const { closestCornersMock } = vi.hoisted(() => ({
  closestCornersMock: vi.fn(),
}));

vi.mock('@dnd-kit/core', () => ({
  closestCorners: closestCornersMock,
}));

import { createCollisionDetection } from '../dnd/collisionDetection';

const rect = (left: number, top: number, right: number, bottom: number): DOMRect => ({
  left,
  top,
  right,
  bottom,
  width: right - left,
  height: bottom - top,
  x: left,
  y: top,
  toJSON: () => ({}),
});

const makeArgs = (overrides: {
  pointerCoordinates?: { x: number; y: number } | null;
  rects?: Map<string, DOMRect>;
  active?: unknown;
  droppableContainers?: unknown[];
} = {}) => ({
  active: overrides.active,
  droppableRects: overrides.rects ?? new Map<string, DOMRect>(),
  droppableContainers: overrides.droppableContainers ?? [],
  pointerCoordinates: overrides.pointerCoordinates ?? null,
}) as unknown as Parameters<ReturnType<typeof createCollisionDetection>>[0];

describe('createCollisionDetection', () => {
  beforeEach(() => {
    closestCornersMock.mockReset();
    closestCornersMock.mockReturnValue([{ id: 'fallback' }]);
  });

  it('falls back to closestCorners when there is no pointer position', () => {
    const detect = createCollisionDetection(['zone']);

    const result = detect(makeArgs({ rects: new Map([['zone', rect(0, 0, 100, 100)]]) }));

    expect(result).toEqual([{ id: 'fallback' }]);
    expect(closestCornersMock).toHaveBeenCalledTimes(1);
  });

  it('returns a priority zone only when the pointer is inside its rect', () => {
    const detect = createCollisionDetection(['zone']);
    const rects = new Map([['zone', rect(100, 100, 200, 200)]]);

    expect(detect(makeArgs({ pointerCoordinates: { x: 150, y: 150 }, rects }))).toEqual([
      { id: 'zone', data: { value: 0 } },
    ]);
    expect(closestCornersMock).not.toHaveBeenCalled();

    closestCornersMock.mockClear();
    expect(detect(makeArgs({ pointerCoordinates: { x: 50, y: 50 }, rects }))).toEqual([{ id: 'fallback' }]);
    expect(closestCornersMock).toHaveBeenCalledTimes(1);
  });

  it('returns the first matching zone according to priority order', () => {
    const detect = createCollisionDetection(['first', 'second']);
    const rects = new Map([
      ['first', rect(0, 0, 100, 100)],
      ['second', rect(0, 0, 100, 100)],
    ]);

    expect(detect(makeArgs({ pointerCoordinates: { x: 10, y: 10 }, rects }))).toEqual([
      { id: 'first', data: { value: 0 } },
    ]);
  });

  it('ignores priority zones that have no measured rect', () => {
    const detect = createCollisionDetection(['missing', 'present']);
    const rects = new Map([['present', rect(0, 0, 100, 100)]]);

    expect(detect(makeArgs({ pointerCoordinates: { x: 10, y: 10 }, rects }))).toEqual([
      { id: 'present', data: { value: 0 } },
    ]);
  });

  it('returns closestCorners when no configured zones exist', () => {
    const detect = createCollisionDetection([]);

    const result = detect(makeArgs({ pointerCoordinates: { x: 10, y: 10 } }));

    expect(result).toEqual([{ id: 'fallback' }]);
    expect(closestCornersMock).toHaveBeenCalledTimes(1);
  });

  it('does not treat gap ids as special targets', () => {
    const detect = createCollisionDetection([]);
    const rects = new Map([
      ['live-gap-1', rect(0, 100, 100, 100)],
      ['live-group-2', rect(0, 100, 100, 200)],
    ]);

    detect(makeArgs({
      pointerCoordinates: { x: 50, y: 120 },
      rects,
      droppableContainers: [{ id: 'live-gap-1' }, { id: 'live-group-2' }],
    }));

    expect(closestCornersMock).toHaveBeenCalledTimes(1);
  });
});
