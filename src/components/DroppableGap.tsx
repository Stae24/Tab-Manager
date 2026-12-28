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
  const { ref, expanded, expandedHeight } = useProximityGap(
    gapId,
    active,
    isDraggingGroup,
    panelType
  );

  return (
    <div
      ref={ref}
      className={cn(
        "w-full pointer-events-none",
        !expanded && "h-0"
      )}
      style={expanded ? { height: expandedHeight, paddingBottom: `${tabGap}px` } : undefined}
    >
      {expanded && (
        <div className="w-full h-full rounded border border-dashed border-gx-accent/60 bg-gx-accent/10 transition-opacity duration-100" />
      )}
    </div>
  );
};
