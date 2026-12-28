import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { Virtualizer } from '@tanstack/react-virtual';

import { VirtualizedLiveList } from '../VirtualizedLiveList';
import type { DashboardRow, Island as IslandType, Tab as TabType } from '../../types/index';

const mockStore = {
  appearanceSettings: {
    dropzonePadding: 8,
  },
};

vi.mock('../../store/useStore', () => ({
  useStore: (selector?: (state: typeof mockStore) => unknown) =>
    selector ? selector(mockStore) : mockStore,
}));

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  verticalListSortingStrategy: {},
}));

vi.mock('../Island', () => ({
  Island: ({ island }: { island: IslandType }) => <div data-testid={`island-${island.id}`}>{island.title}</div>,
}));

vi.mock('../TabCard', () => ({
  TabCard: ({ tab, onClick }: { tab: TabType; onClick: () => void }) => (
    <button data-testid={`tab-${tab.id}`} onClick={onClick}>{tab.title}</button>
  ),
}));

vi.mock('../DroppableGap', () => ({
  DroppableGap: ({ index }: { index: number }) => <div data-testid={`gap-${index}`} />,
}));

const tab = {
  id: 'live-tab-1',
  title: 'Example Tab',
  url: 'https://example.com',
  favicon: '',
  active: false,
  discarded: false,
  windowId: 1,
  index: 0,
  groupId: -1,
  muted: false,
  pinned: false,
  audible: false,
} as TabType;

const island = {
  id: 'live-group-1',
  title: 'Example Island',
  color: 'cyan',
  collapsed: false,
  tabs: [tab],
} as IslandType;

function createVirtualizer(items = [{ key: 0, index: 0, start: 0 }]) {
  return {
    getTotalSize: () => 40,
    getVirtualItems: () => items,
    measureElement: () => undefined,
  } as unknown as Virtualizer<HTMLDivElement, Element>;
}

function renderList(overrides: Partial<React.ComponentProps<typeof VirtualizedLiveList>> = {}) {
  const props: React.ComponentProps<typeof VirtualizedLiveList> = {
    islands: [tab],
    rowItems: [{ type: 'item', id: tab.id, item: tab } as DashboardRow],
    virtualizer: createVirtualizer(),
    handleTabClick: vi.fn(),
    moveToVault: vi.fn(),
    saveToVault: vi.fn(),
    closeTab: vi.fn(),
    onRenameGroup: vi.fn(),
    onToggleCollapse: vi.fn(),
    isCreatingIsland: false,
    creatingTabId: null,
    searchQuery: '',
    setCreateRef: vi.fn(),
    setBottomRef: vi.fn(),
    isCreateOver: false,
    ...overrides,
  };
  return { ...render(<VirtualizedLiveList {...props} />), props };
}

describe('VirtualizedLiveList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the create island dropzone', () => {
    renderList();
    expect(screen.getByText('Tactical Island creation')).toBeInTheDocument();
  });

  it('shows creating state', () => {
    renderList({ isCreatingIsland: true });
    expect(screen.getByText('Creating Island...')).toBeInTheDocument();
  });

  it('renders a tab row and forwards clicks', async () => {
    const { props } = renderList();
    await userEvent.click(screen.getByTestId('tab-live-tab-1'));
    expect(props.handleTabClick).toHaveBeenCalledWith('live-tab-1');
  });

  it('renders an island row', () => {
    renderList({
      islands: [island],
      rowItems: [{ type: 'item', id: island.id, item: island } as DashboardRow],
    });
    expect(screen.getByTestId('island-live-group-1')).toHaveTextContent('Example Island');
  });

  it('renders a gap row', () => {
    renderList({
      islands: [],
      rowItems: [{ type: 'gap', index: 3 } as unknown as DashboardRow],
    });
    expect(screen.getByTestId('gap-3')).toBeInTheDocument();
  });

  it('skips rows with no item', () => {
    renderList({
      islands: [],
      rowItems: [{ type: 'item', id: 'missing', item: null } as unknown as DashboardRow],
    });
    expect(screen.queryByTestId(/^tab-/)).not.toBeInTheDocument();
  });

  it('remeasures rendered rows synchronously when rowItems change', () => {
    const measureElement = vi.fn();
    const virtualizer = {
      getTotalSize: () => 40,
      getVirtualItems: () => [{ key: 0, index: 0, start: 0 }],
      measureElement,
    } as unknown as Virtualizer<HTMLDivElement, Element>;
    const { rerender, props } = renderList({ virtualizer });
    measureElement.mockClear();

    const updatedTab = { ...tab, title: 'Updated Tab' } as TabType;
    rerender(
      <VirtualizedLiveList
        {...props}
        islands={[updatedTab]}
        rowItems={[{ type: 'item', id: updatedTab.id, item: updatedTab } as DashboardRow]}
      />
    );

    expect(
      measureElement.mock.calls.some(
        ([node]) => node instanceof HTMLElement && node.getAttribute('data-index') === '0'
      )
    ).toBe(true);
  });
});
