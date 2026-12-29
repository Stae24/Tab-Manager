import React from 'react';
import { createPortal } from 'react-dom';
import type { DragTarget, IndicatorRect } from './dragTarget';

interface DropIndicatorProps {
  target: DragTarget | null;
  indicator: IndicatorRect | null;
}

export const DropIndicator: React.FC<DropIndicatorProps> = ({ target, indicator }) => {
  if (!target || !indicator || target.zone === 'create-island') return null;
  if (typeof document === 'undefined' || !document.body) return null;

  return createPortal(
    <div
      data-testid="drop-indicator"
      data-target-panel={target.panel}
      data-target-container={String(target.containerId)}
      data-target-index={target.index}
      data-target-zone={target.zone ?? ''}
      className="pointer-events-none fixed z-[9998] flex items-center -translate-y-1/2"
      style={{ top: indicator.top, left: indicator.left, width: indicator.width }}
    >
      <div className="w-2 h-2 rounded-full bg-gx-accent shadow-[0_0_8px_rgba(127,34,254,0.8)] -ml-0.5 shrink-0" />
      <div className="flex-1 h-[3px] rounded-full bg-gx-accent shadow-[0_0_10px_rgba(127,34,254,0.7)]" />
      <div className="w-2 h-2 rounded-full bg-gx-accent shadow-[0_0_8px_rgba(127,34,254,0.8)] -mr-0.5 shrink-0" />
    </div>,
    document.body
  );
};
