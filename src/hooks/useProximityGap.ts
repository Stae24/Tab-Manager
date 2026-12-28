import { useState, useEffect, useRef, useCallback } from 'react';
import { useDroppable, Active } from '@dnd-kit/core';
import { usePointerPosition } from '../contexts/PointerPositionContext';
import {
  BASE_FONT_SIZE,
  TAB_GAP_DEFAULT,
  PROXIMITY_THRESHOLD_UP_REM,
  PROXIMITY_THRESHOLD_DOWN_REM,
  PROXIMITY_HYSTERESIS_PX,
  PROXIMITY_GAP_TOP_MARGIN_PX,
} from '../constants';
import { isVaultId, isLiveId } from '../store/utils';
import { useStore } from '../store/useStore';

export const useProximityGap = (gapId: string, active: Active | null, isDraggingGroup?: boolean, panelType?: 'live' | 'vault') => {
  const { pointerPosition } = usePointerPosition();
  const disableProximityGap = useStore(state => state.appearanceSettings.disableProximityGap);
  const tabGap = useStore(state => state.appearanceSettings.tabGap) ?? TAB_GAP_DEFAULT;
  const { setNodeRef, isOver } = useDroppable({ id: gapId });
  const gapRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [expandedHeight, setExpandedHeight] = useState(0);

  const isExpandedRef = useRef(false);
  const expandedHeightRef = useRef(0);
  const lastDragIdRef = useRef<string | null>(null);
  const lastCalculationRef = useRef<{ x: number; y: number } | null>(null);

  const ref = useCallback((node: HTMLDivElement | null) => {
    gapRef.current = node;
    setNodeRef(node);
  }, [setNodeRef]);

  const setGapState = useCallback((nextExpanded: boolean, nextHeight: number) => {
    if (isExpandedRef.current === nextExpanded && expandedHeightRef.current === nextHeight) {
      return;
    }
    isExpandedRef.current = nextExpanded;
    expandedHeightRef.current = nextHeight;
    setExpanded(nextExpanded);
    setExpandedHeight(nextHeight);
  }, []);

  useEffect(() => {
    if (!active || isDraggingGroup) {
      lastDragIdRef.current = null;
      lastCalculationRef.current = null;
      setGapState(false, 0);
      return;
    }

    const handleScrollOrResize = () => {
      lastCalculationRef.current = null;
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [active, isDraggingGroup, setGapState]);

  useEffect(() => {
    if (!active || !gapRef.current || isDraggingGroup) {
      setGapState(false, 0);
      return;
    }

    if (disableProximityGap) {
      setGapState(false, 0);
      return;
    }

    const activeId = String(active.id);
    if (activeId !== lastDragIdRef.current) {
      lastDragIdRef.current = activeId;
      lastCalculationRef.current = null;
    }

    // Consolidated cross-panel drag check
    const isCrossPanelDrag =
      (panelType === 'live' && isVaultId(activeId)) ||
      (panelType === 'vault' && isLiveId(activeId));

    if (isCrossPanelDrag) {
      setGapState(false, 0);
      return;
    }

    if (!pointerPosition) {
      setGapState(false, 0);
      return;
    }

    // Performance optimization: only recalculate when pointer moves significantly
    const shouldRecalculate = !lastCalculationRef.current ||
      Math.abs(pointerPosition.x - lastCalculationRef.current.x) > 2 ||
      Math.abs(pointerPosition.y - lastCalculationRef.current.y) > 2;

    if (!shouldRecalculate) {
      // Use cached values - state is already set from previous calculation
      return;
    }

    lastCalculationRef.current = { x: pointerPosition.x, y: pointerPosition.y };

    // Measure fresh on every calculation: optimistic moves and group resizing shift
    // seams during a drag, so any cached rect goes stale under the pointer.
    const gapRect = gapRef.current.getBoundingClientRect();
    const baseRem = parseFloat(getComputedStyle(document.documentElement).fontSize) || BASE_FONT_SIZE;
    const pointerY = pointerPosition.y;
    const distance = pointerY - gapRect.top;

    // Visual seam between the previous island's paddingBottom (tabGap) and the next island's top edge.
    // Cover the full visual gap above gapRect.top plus a tight band below it so dragging into the next
    // group's first tab never pops open the gap above it.
    const enterUp = Math.max(tabGap + PROXIMITY_GAP_TOP_MARGIN_PX, PROXIMITY_THRESHOLD_UP_REM * baseRem);
    const enterDown = PROXIMITY_THRESHOLD_DOWN_REM * baseRem;

    const wasExpanded = isExpandedRef.current;
    const upThreshold = wasExpanded ? enterUp + PROXIMITY_HYSTERESIS_PX : enterUp;
    const downThreshold = wasExpanded
      ? Math.max(enterDown, expandedHeightRef.current) + PROXIMITY_HYSTERESIS_PX
      : enterDown;
    const horizontalPad = wasExpanded ? PROXIMITY_HYSTERESIS_PX : 0;

    const expandUp = distance < 0 && Math.abs(distance) < upThreshold;
    const expandDown = distance >= 0 && distance < downThreshold;
    const isWithinHorizontal =
      pointerPosition.x >= gapRect.left - horizontalPad &&
      pointerPosition.x <= gapRect.right + horizontalPad;

    const shouldExpand = (expandUp || expandDown) && isWithinHorizontal;

    if (shouldExpand) {
      const nextHeight = active.rect?.current?.initial?.height != null
        ? active.rect.current.initial.height + tabGap
        : tabGap;
      setGapState(true, nextHeight);
    } else {
      setGapState(false, 0);
    }
  }, [active, isDraggingGroup, pointerPosition, panelType, disableProximityGap, tabGap, setGapState]);

  return { ref, isOver, expanded, expandedHeight };
};
