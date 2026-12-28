import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Active } from '@dnd-kit/core';
import { renderHook, act } from '@testing-library/react';
import { useProximityGap } from '../../hooks/useProximityGap';

const mockSetNodeRef = vi.fn();

vi.mock('@dnd-kit/core', () => ({
  useDroppable: vi.fn(() => ({
    setNodeRef: mockSetNodeRef,
    isOver: false,
  })),
}));

const pointerState = {
  pointerPosition: null as { x: number; y: number } | null,
  isDragging: false,
};

vi.mock('../../contexts/PointerPositionContext', () => ({
  usePointerPosition: () => ({
    get pointerPosition() {
      return pointerState.pointerPosition;
    },
    get isDragging() {
      return pointerState.isDragging;
    },
  }),
}));

describe('useProximityGap with scroll/resize', () => {
  let addEventListenerSpy: any;
  let removeEventListenerSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    pointerState.pointerPosition = null;
    pointerState.isDragging = false;
    addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
  });

  afterEach(() => {
    addEventListenerSpy.mockRestore();
    removeEventListenerSpy.mockRestore();
  });

  it('registers scroll and resize listeners when active drag starts', () => {
    const active = { id: 'test-active' } as unknown as Active;

    const { result, rerender } = renderHook(
      ({ active }) => useProximityGap('test-gap', active, false),
      { initialProps: { active } }
    );

    const mockNode = document.createElement('div');
    const rectSpy = vi.spyOn(mockNode, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 0,
      right: 100,
      bottom: 120,
      width: 100,
      height: 20,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);

    act(() => {
      result.current.ref(mockNode);
    });

    rerender({ active });

    expect(addEventListenerSpy).toHaveBeenCalledWith('scroll', expect.any(Function), true);
    expect(addEventListenerSpy).toHaveBeenCalledWith('resize', expect.any(Function));

    rectSpy.mockRestore();
  });

  it('refreshes cached position on scroll while dragging', () => {
    const active = {
      id: 'test-active',
      rect: {
        current: {
          initial: {
            height: 38
          }
        }
      }
    } as unknown as Active;

    const { result, rerender } = renderHook(
      ({ active }) => useProximityGap('test-gap', active, false),
      { initialProps: { active } }
    );

    const mockNode = document.createElement('div');
    const rectSpy = vi.spyOn(mockNode, 'getBoundingClientRect')
      .mockReturnValueOnce({
        top: 100,
        left: 0,
        right: 100,
        bottom: 120,
        width: 100,
        height: 20,
        x: 0,
        y: 100,
        toJSON: () => ({}),
      } as DOMRect);

    vi.stubGlobal('getComputedStyle', vi.fn().mockReturnValue({ fontSize: '16px' }));

    act(() => {
      result.current.ref(mockNode);
    });

    pointerState.pointerPosition = { x: 50, y: 110 };
    rerender({ active });

    expect(result.current.expanded).toBe(true);

    rectSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('refreshes cached position on resize while dragging', () => {
    const active = { id: 'test-active' } as unknown as Active;

    const { result, rerender } = renderHook(
      ({ active }) => useProximityGap('test-gap', active, false),
      { initialProps: { active } }
    );

    const mockNode = document.createElement('div');
    const rectSpy = vi.spyOn(mockNode, 'getBoundingClientRect')
      .mockReturnValueOnce({
        top: 100,
        left: 0,
        right: 100,
        bottom: 120,
        width: 100,
        height: 20,
        x: 0,
        y: 100,
        toJSON: () => ({}),
      } as DOMRect);
    vi.stubGlobal('getComputedStyle', vi.fn().mockReturnValue({ fontSize: '16px' }));

    act(() => {
      result.current.ref(mockNode);
    });

    pointerState.pointerPosition = { x: 50, y: 110 };
    rerender({ active });
    expect(result.current.expanded).toBe(true);

    // Pointer moves far below the stale cached rect, so the gap collapses.
    pointerState.pointerPosition = { x: 50, y: 310 };
    rerender({ active: { ...active } });
    expect(result.current.expanded).toBe(false);

    const resizeHandler = addEventListenerSpy.mock.calls.find(
      (call: any[]) => call[0] === 'resize'
    )?.[1] as (() => void) | undefined;
    expect(resizeHandler).toBeDefined();

    rectSpy.mockReturnValueOnce({
      top: 300,
      left: 0,
      right: 100,
      bottom: 320,
      width: 100,
      height: 20,
      x: 0,
      y: 300,
      toJSON: () => ({}),
    } as DOMRect);

    act(() => {
      resizeHandler?.();
    });

    // New cached position places the pointer inside the gap again.
    pointerState.pointerPosition = { x: 50, y: 314 };
    rerender({ active: { ...active } });
    expect(result.current.expanded).toBe(true);

    rectSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('removes listeners when active becomes null', () => {
    const active: Active | null = { id: 'test-active' } as unknown as Active;

    const { result, rerender } = renderHook(
      ({ active }: { active: Active | null }) => useProximityGap('test-gap', active, false),
      { initialProps: { active: active as Active | null } }
    );

    const mockNode = document.createElement('div');
    const rectSpy = vi.spyOn(mockNode, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 0,
      right: 100,
      bottom: 120,
      width: 100,
      height: 20,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);

    act(() => {
      result.current.ref(mockNode);
    });

    rerender({ active: null });

    expect(removeEventListenerSpy).toHaveBeenCalledWith('scroll', expect.any(Function), true);
    expect(removeEventListenerSpy).toHaveBeenCalledWith('resize', expect.any(Function));

    rectSpy.mockRestore();
  });

  it('removes listeners when isDraggingGroup becomes true', () => {
    const active = { id: 'test-active' } as unknown as Active;

    const { result, rerender } = renderHook(
      ({ active, isDraggingGroup }) => useProximityGap('test-gap', active, isDraggingGroup),
      { initialProps: { active, isDraggingGroup: false } }
    );

    const mockNode = document.createElement('div');
    const rectSpy = vi.spyOn(mockNode, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 0,
      right: 100,
      bottom: 120,
      width: 100,
      height: 20,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);

    act(() => {
      result.current.ref(mockNode);
    });

    rerender({ active, isDraggingGroup: true });

    expect(removeEventListenerSpy).toHaveBeenCalledWith('scroll', expect.any(Function), true);
    expect(removeEventListenerSpy).toHaveBeenCalledWith('resize', expect.any(Function));

    rectSpy.mockRestore();
  });
});

describe('useProximityGap cross-panel suppression', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pointerState.pointerPosition = null;
    pointerState.isDragging = false;
  });

  it('does not expand gap for cross-panel drags (live panel, vault item)', () => {
    const active = { id: 'vault-tab-123' } as unknown as Active;

    const { result, rerender } = renderHook(
      ({ active }) => useProximityGap('test-gap', active, false, 'live'),
      { initialProps: { active } }
    );

    const mockNode = document.createElement('div');
    const rectSpy = vi.spyOn(mockNode, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 0,
      right: 100,
      bottom: 120,
      width: 100,
      height: 20,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);

    vi.stubGlobal('getComputedStyle', vi.fn().mockReturnValue({ fontSize: '16px' }));

    act(() => {
      result.current.ref(mockNode);
    });

    pointerState.pointerPosition = { x: 50, y: 110 };
    rerender({ active });

    expect(result.current.expanded).toBe(false);
    expect(result.current.expandedHeight).toBe(0);

    rectSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('does not expand gap for cross-panel drags (vault panel, live item)', () => {
    const active = { id: 'live-tab-123' } as unknown as Active;

    const { result, rerender } = renderHook(
      ({ active }) => useProximityGap('test-gap', active, false, 'vault'),
      { initialProps: { active } }
    );

    const mockNode = document.createElement('div');
    const rectSpy = vi.spyOn(mockNode, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 0,
      right: 100,
      bottom: 120,
      width: 100,
      height: 20,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);

    vi.stubGlobal('getComputedStyle', vi.fn().mockReturnValue({ fontSize: '16px' }));

    act(() => {
      result.current.ref(mockNode);
    });

    pointerState.pointerPosition = { x: 50, y: 110 };
    rerender({ active });

    expect(result.current.expanded).toBe(false);
    expect(result.current.expandedHeight).toBe(0);

    rectSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('expands gap for same-panel drags (live panel, live item)', () => {
    const active = {
      id: 'live-tab-123',
      rect: {
        current: {
          initial: {
            height: 38
          }
        }
      }
    } as unknown as Active;

    const { result, rerender } = renderHook(
      ({ active }) => useProximityGap('test-gap', active, false, 'live'),
      { initialProps: { active } }
    );

    const mockNode = document.createElement('div');
    const rectSpy = vi.spyOn(mockNode, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 0,
      right: 100,
      bottom: 120,
      width: 100,
      height: 20,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);

    vi.stubGlobal('getComputedStyle', vi.fn().mockReturnValue({ fontSize: '16px' }));

    act(() => {
      result.current.ref(mockNode);
    });

    pointerState.pointerPosition = { x: 50, y: 110 };
    rerender({ active });

    expect(result.current.expanded).toBe(true);
    expect(result.current.expandedHeight).toBe(46);

    rectSpy.mockRestore();
    vi.unstubAllGlobals();
  });
});
