import React from 'react';
import { useDndContext } from '@dnd-kit/core';
import { useProximityGap } from '../hooks/useProximityGap';
import { useStore } from '../store/useStore';
import { TAB_GAP_DEFAULT } from '../constants';
import { cn } from '../utils/cn';

interface DroppableGapProps {
  index: number;
  panelType: 'live' | 'vault';
  isDraggingGroup?: boolean;
}

export const DroppableGap: React.FC<DroppableGapProps> = ({ index, panelType, isDraggingGroup }) => {
  const { active } = useDndContext();
  const tabGap = useStore((s) => s.appearanceSettings.tabGap) ?? TAB_GAP_DEFAULT;
  const gapId = `${panelType}-gap-${index}`;
  const { ref, expanded } = useProximityGap(
    gapId,
    active,
    isDraggingGroup,
    panelType
  );

  // Zero layout height so the gap never pushes items down by an extra tab height while the
  // dragged tab is still rendered in its source container. The indicator renders as an overlay
  // centered inside the existing tabGap seam between consecutive groups.
  return (
    <div
      ref={ref}
      data-gap-expanded={expanded ? 'true' : 'false'}
      className={cn('relative w-full h-0 pointer-events-none')}
    >
      {expanded && (
        <div
          className="absolute left-0 right-0 flex items-center z-30 pointer-events-none"
          style={{ top: `${-(tabGap / 2)}px`, transform: 'translateY(-50%)' }}
        >
          <div className="w-2 h-2 rounded-full bg-gx-accent shadow-[0_0_8px_rgba(127,34,254,0.8)] -ml-0.5 shrink-0" />
          <div className="flex-1 h-[3px] rounded-full bg-gx-accent shadow-[0_0_10px_rgba(127,34,254,0.7)]" />
          <div className="w-2 h-2 rounded-full bg-gx-accent shadow-[0_0_8px_rgba(127,34,254,0.8)] -mr-0.5 shrink-0" />
        </div>
      )}
    </div>
  );
};
