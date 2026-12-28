import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';

interface GapMockResult {
  ref: ReturnType<typeof vi.fn>;
  expanded: boolean;
  expandedHeight: number;
}

const { mockState } = vi.hoisted(() => ({
  mockState: {
    proximityResult: {
      ref: vi.fn(),
      expanded: false,
      expandedHeight: 0,
    } as GapMockResult,
    dndContextResult: { active: null as { id: string } | null },
    droppableResult: {
      setNodeRef: vi.fn(),
      isOver: false,
      active: null,
      rect: { current: null },
      node: { current: null },
      over: null,
    },
    useProximityGap: vi.fn<(gapId: string, active: unknown, isDraggingGroup?: boolean, panelType?: string) => GapMockResult>(),
  },
}));

vi.mock('@dnd-kit/core', () => ({
  useDndContext: () => mockState.dndContextResult,
  useDroppable: () => mockState.droppableResult,
}));

vi.mock('../../hooks/useProximityGap', () => ({
  useProximityGap: (...args: Parameters<typeof mockState.useProximityGap>) => {
    mockState.useProximityGap(...args);
    return mockState.proximityResult;
  },
}));

import { DroppableGap } from '../DroppableGap';

describe('DroppableGap', () => {
  beforeEach(() => {
    mockState.proximityResult = {
      ref: vi.fn(),
      expanded: false,
      expandedHeight: 0,
    };
    mockState.dndContextResult = { active: null };
    mockState.useProximityGap.mockClear();
  });

  describe('Rendering', () => {
    it('renders without crashing', () => {
      const { container } = render(<DroppableGap index={0} panelType="live" />);
      expect(container.firstChild).toBeInTheDocument();
    });

    it('has minimal height when not expanded', () => {
      const { container } = render(<DroppableGap index={0} panelType="live" />);
      expect(container.firstChild).toHaveClass('h-0');
    });

    it('renders zero-height indicator without expanding layout when expanded=true', () => {
      mockState.proximityResult.expanded = true;
      mockState.proximityResult.expandedHeight = 38;

      const { container } = render(<DroppableGap index={0} panelType="live" />);
      expect(container.firstChild).toHaveClass('h-0');
      expect(container.firstChild).toHaveAttribute('data-gap-expanded', 'true');
      expect(container.firstChild?.firstChild).toBeInTheDocument();
    });
  });

  describe('ID Generation', () => {
    it('generates correct ID for live panel gap', () => {
      render(<DroppableGap index={5} panelType="live" />);

      expect(mockState.useProximityGap).toHaveBeenCalledWith('live-gap-5', null, undefined, 'live');
    });

    it('generates correct ID for vault panel gap', () => {
      render(<DroppableGap index={3} panelType="vault" />);

      expect(mockState.useProximityGap).toHaveBeenCalledWith('vault-gap-3', null, undefined, 'vault');
    });
  });

  describe('useProximityGap arguments', () => {
    it('passes active from DndContext', () => {
      const active = { id: 'test-id' };
      mockState.dndContextResult = { active };

      render(<DroppableGap index={0} panelType="live" />);

      expect(mockState.useProximityGap).toHaveBeenCalledWith('live-gap-0', active, undefined, 'live');
    });

    it('passes isDraggingGroup for live panel', () => {
      render(<DroppableGap index={0} panelType="live" isDraggingGroup={true} />);

      expect(mockState.useProximityGap).toHaveBeenCalledWith('live-gap-0', null, true, 'live');
    });

    it('forwards isDraggingGroup with vault panelType', () => {
      render(<DroppableGap index={0} panelType="vault" isDraggingGroup={true} />);

      expect(mockState.useProximityGap).toHaveBeenCalledWith('vault-gap-0', null, true, 'vault');
    });
  });
});
