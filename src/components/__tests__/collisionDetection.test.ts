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

  it('prefers an expanded proximity gap when the pointer is inside its rect', () => {
    const detect = createCollisionDetection(['live-bottom']);
    const rects = new Map([
      ['live-bottom', rect(0, 500, 100, 600)],
      ['live-gap-1', rect(0, 100, 100, 148)],
      ['live-group-2', rect(0, 148, 100, 240)],
    ]);

    const result = detect(makeArgs({ pointerCoordinates: { x: 50, y: 120 }, rects }));

    expect(result).toEqual([{ id: 'live-gap-1', data: { value: 0 } }]);
    expect(closestCornersMock).not.toHaveBeenCalled();
  });

  it('matches an expanded proximity gap when pointer is in the tabGap seam above it', () => {
    const detect = createCollisionDetection(['live-bottom'], () => 20);
    const rects = new Map([
      ['live-bottom', rect(0, 500, 100, 600)],
      ['live-gap-1', rect(0, 100, 100, 156)],
      ['live-group-1', rect(0, 0, 100, 100)],
    ]);

    const result = detect(makeArgs({ pointerCoordinates: { x: 50, y: 90 }, rects }));

    expect(result).toEqual([{ id: 'live-gap-1', data: { value: 0 } }]);
    expect(closestCornersMock).not.toHaveBeenCalled();
  });

  it('filters out collapsed proximity gaps before calling closestCorners', () => {
    const detect = createCollisionDetection([]);
    const rects = new Map([
      ['live-gap-1', rect(0, 100, 100, 100)], // height === 0
      ['live-group-2', rect(0, 100, 100, 200)],
    ]);
    const droppableContainers = [
      { id: 'live-gap-1' },
      { id: 'live-group-2' },
    ];

    detect({
      droppableRects: rects,
      droppableContainers,
      pointerCoordinates: { x: 50, y: 120 },
    } as unknown as Parameters<ReturnType<typeof createCollisionDetection>>[0]);

    expect(closestCornersMock).toHaveBeenCalledTimes(1);
    const passedArgs = closestCornersMock.mock.calls[0][0] as { droppableContainers: Array<{ id: string }> };
    expect(passedArgs.droppableContainers.map((c) => c.id)).toEqual(['live-group-2']);
  });

  it('prefers the seam gap for a tab drag even before data-gap-expanded flips to true', () => {
    const gapNode = document.createElement('div');
    gapNode.setAttribute('data-gap-expanded', 'false');
    const detect = createCollisionDetection([], () => 8);
    const rects = new Map([
      ['live-gap-1', rect(0, 100, 100, 100)], // zero layout height
      ['live-tab-2', rect(0, 100, 100, 140)],
      ['live-group-2', rect(0, 100, 100, 200)],
    ]);

    const result = detect(makeArgs({
      active: { id: 'live-tab-1', data: { current: { type: 'tab' } } },
      rects,
      droppableContainers: [
        { id: 'live-gap-1', node: { current: gapNode } },
        { id: 'live-tab-2' },
        { id: 'live-group-2' },
      ],
      pointerCoordinates: { x: 50, y: 96 },
    }));

    expect(result).toEqual([{ id: 'live-gap-1', data: { value: 0 } }]);
    expect(closestCornersMock).not.toHaveBeenCalled();
  });

  it('does not hijack drops onto the first tab inside the next group', () => {
    const detect = createCollisionDetection([], () => 8);
    const rects = new Map([
      ['live-gap-1', rect(0, 100, 100, 100)],
      ['live-tab-2', rect(0, 140, 100, 180)],
      ['live-group-2', rect(0, 100, 100, 200)],
    ]);

    const result = detect(makeArgs({
      active: { id: 'live-tab-1', data: { current: { type: 'tab' } } },
      rects,
      droppableContainers: [
        { id: 'live-gap-1' },
        { id: 'live-tab-2' },
        { id: 'live-group-2' },
      ],
      pointerCoordinates: { x: 50, y: 160 },
    }));

    expect(result).toEqual([{ id: 'fallback' }]);
    expect(closestCornersMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the active root tab as the target when the pointer sits in the seam above it', () => {
    const detect = createCollisionDetection([], () => 8);
    const rects = new Map([
      ['live-tab-1', rect(0, 100, 100, 134)],
      ['live-group-1', rect(0, 0, 100, 100)],
    ]);

    const result = detect(makeArgs({
      active: { id: 'live-tab-1', data: { current: { type: 'tab' } } },
      rects,
      droppableContainers: [
        { id: 'live-tab-1' },
        { id: 'live-group-1' },
      ],
      pointerCoordinates: { x: 50, y: 96 },
    }));

    expect(result).toEqual([{ id: 'live-tab-1', data: { value: 0 } }]);
    expect(closestCornersMock).not.toHaveBeenCalled();
  });

  it('keeps the active tab as the target inside its slot and dead zone below it', () => {
    const detect = createCollisionDetection([], () => 2);
    const rects = new Map([
      ['live-tab-1', rect(0, 100, 100, 134)],
      ['live-tab-2', rect(0, 134, 100, 168)],
    ]);

    for (const y of [110, 132, 136, 141]) {
      const result = detect(makeArgs({
        active: { id: 'live-tab-1', data: { current: { type: 'tab' } } },
        rects,
        droppableContainers: [{ id: 'live-tab-1' }, { id: 'live-tab-2' }],
        pointerCoordinates: { x: 50, y },
      }));
      expect(result).toEqual([{ id: 'live-tab-1', data: { value: 0 } }]);
    }
    expect(closestCornersMock).not.toHaveBeenCalled();
  });

  it('falls through to closestCorners beyond the active tab dead zone', () => {
    const detect = createCollisionDetection([], () => 2);
    const rects = new Map([
      ['live-tab-1', rect(0, 100, 100, 134)],
      ['live-tab-2', rect(0, 134, 100, 168)],
    ]);

    const result = detect(makeArgs({
      active: { id: 'live-tab-1', data: { current: { type: 'tab' } } },
      rects,
      droppableContainers: [{ id: 'live-tab-1' }, { id: 'live-tab-2' }],
      pointerCoordinates: { x: 50, y: 160 },
    }));

    expect(result).toEqual([{ id: 'fallback' }]);
    expect(closestCornersMock).toHaveBeenCalledTimes(1);
  });

  it('does not prefer a seam gap for tab drags when proximity gaps are disabled', () => {
    const gapNode = document.createElement('div');
    gapNode.setAttribute('data-gap-expanded', 'false');
    const detect = createCollisionDetection([], () => 8, () => true);
    const rects = new Map([
      ['live-gap-1', rect(0, 100, 100, 100)],
      ['live-group-2', rect(0, 100, 100, 200)],
    ]);

    const result = detect(makeArgs({
      active: { id: 'live-tab-1', data: { current: { type: 'tab' } } },
      rects,
      droppableContainers: [
        { id: 'live-gap-1', node: { current: gapNode } },
        { id: 'live-group-2' },
      ],
      pointerCoordinates: { x: 50, y: 96 },
    }));

    expect(result).toEqual([{ id: 'fallback' }]);
    expect(closestCornersMock).toHaveBeenCalledTimes(1);
  });

  it('activates a zero-height gap when its node has data-gap-expanded="true"', () => {
    const gapNode = document.createElement('div');
    gapNode.setAttribute('data-gap-expanded', 'true');
    const detect = createCollisionDetection([], () => 20);
    const rects = new Map([
      ['live-gap-1', rect(0, 100, 100, 100)], // zero layout height
      ['live-group-2', rect(0, 100, 100, 200)],
    ]);

    const result = detect({
      droppableRects: rects,
      droppableContainers: [
        { id: 'live-gap-1', node: { current: gapNode } },
        { id: 'live-group-2' },
      ],
      pointerCoordinates: { x: 50, y: 92 },
    } as unknown as Parameters<ReturnType<typeof createCollisionDetection>>[0]);

    expect(result).toEqual([{ id: 'live-gap-1', data: { value: 0 } }]);
    expect(closestCornersMock).not.toHaveBeenCalled();
  });
});
