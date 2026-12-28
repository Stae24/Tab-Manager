import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { PointerPositionProvider, usePointerPosition } from '../PointerPositionContext';

const Probe: React.FC = () => {
  const { pointerPosition, isDragging } = usePointerPosition();
  return (
    <div data-testid="probe">
      {JSON.stringify({ pointerPosition, isDragging })}
    </div>
  );
};

const readProbe = () =>
  JSON.parse(screen.getByTestId('probe').textContent ?? '{}') as {
    pointerPosition: { x: number; y: number } | null;
    isDragging: boolean;
  };

describe('PointerPositionContext', () => {
  let rafCallbacks: FrameRequestCallback[];
  let cancelAnimationFrameMock: ReturnType<typeof vi.fn>;
  let nextRafId: number;

  beforeEach(() => {
    rafCallbacks = [];
    nextRafId = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      nextRafId += 1;
      return nextRafId;
    });
    cancelAnimationFrameMock = vi.fn();
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrameMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const flushRaf = () => {
    const callbacks = rafCallbacks;
    rafCallbacks = [];
    act(() => {
      callbacks.forEach((cb) => cb(0));
    });
  };

  it('provides default values without a provider', () => {
    render(<Probe />);

    expect(readProbe()).toEqual({ pointerPosition: null, isDragging: false });
  });

  it('tracks pointer position only while dragging', () => {
    const { rerender } = render(
      <PointerPositionProvider isDragging={true}>
        <Probe />
      </PointerPositionProvider>
    );

    expect(readProbe().isDragging).toBe(true);

    act(() => {
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 10, clientY: 20 }));
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, clientY: 40 }));
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 30, clientY: 60 }));
    });

    expect(rafCallbacks.length).toBe(1);
    flushRaf();

    expect(readProbe().pointerPosition).toEqual({ x: 20, y: 40 });

    rerender(
      <PointerPositionProvider isDragging={false}>
        <Probe />
      </PointerPositionProvider>
    );

    expect(readProbe().pointerPosition).toBeNull();
    expect(readProbe().isDragging).toBe(false);
  });

  it('ignores pointer movement when not dragging', () => {
    render(
      <PointerPositionProvider isDragging={false}>
        <Probe />
      </PointerPositionProvider>
    );

    act(() => {
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 10, clientY: 20 }));
    });

    expect(rafCallbacks.length).toBe(0);
    expect(readProbe().pointerPosition).toBeNull();
  });

  it('cancels pending frames and removes listeners on unmount', () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');

    const { unmount } = render(
      <PointerPositionProvider isDragging={true}>
        <Probe />
      </PointerPositionProvider>
    );

    const pointerMoveCall = addSpy.mock.calls.find((call) => call[0] === 'pointermove');
    expect(pointerMoveCall).toBeDefined();
    const pointerMoveHandler = pointerMoveCall?.[1];
    expect(pointerMoveHandler).toEqual(expect.any(Function));
    expect(addSpy).toHaveBeenCalledWith('pointermove', pointerMoveHandler, { passive: true });

    act(() => {
      document.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 }));
    });
    expect(rafCallbacks.length).toBe(1);
    const pendingFrameId = nextRafId;
    expect(pendingFrameId).toBeGreaterThan(0);

    unmount();

    expect(removeSpy).toHaveBeenCalledWith('pointermove', pointerMoveHandler);
    expect(cancelAnimationFrameMock).toHaveBeenCalledWith(pendingFrameId);
  });
});
