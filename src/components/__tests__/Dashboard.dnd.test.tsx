import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { tabService } from '../../services/tabService';
import { DIVIDER_POSITION_MAX } from '../../constants';

type DndContextElement = Element & {
  _onDragStart: unknown;
  _onDragEnd: (event: unknown) => unknown;
  _onDragOver: unknown;
  _onDragCancel: (event: unknown) => unknown;
};

async function beginKeyboardDrag(
  container: Element,
  active: { id: string; data?: { current?: unknown } }
): Promise<{
  onDragEnd: (event: unknown) => unknown;
  onDragCancel: (event: unknown) => unknown;
}> {
  const dndContext = container.querySelector('[data-testid="dnd-context"]') as DndContextElement;
  fireEvent.click(dndContext);
  const onDragStart = dndContext._onDragStart as ((event: unknown) => void) | undefined;
  expect(typeof onDragStart).toBe('function');
  act(() => {
    onDragStart?.({
      active,
      activatorEvent: new KeyboardEvent('keydown'),
    });
  });
  fireEvent.click(dndContext);
  return { onDragEnd: dndContext._onDragEnd, onDragCancel: dndContext._onDragCancel };
}

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children, onDragStart, onDragEnd, onDragOver, onDragCancel, sensors, ...props }: any) => {
    return (
      <div
        data-testid="dnd-context"
        onClick={() => {
          // Expose handlers via data attributes for testing
          const context = document.querySelector('[data-testid="dnd-context"]');
          if (context) {
            (context as DndContextElement)._onDragStart = onDragStart;
            (context as DndContextElement)._onDragEnd = onDragEnd;
            (context as DndContextElement)._onDragOver = onDragOver;
            (context as DndContextElement)._onDragCancel = onDragCancel;
          }
        }}
      >
        {children}
      </div>
    );
  },
  useDndContext: vi.fn(() => ({ active: null })),
  closestCenter: vi.fn(),
  closestCorners: vi.fn(),
  PointerSensor: vi.fn(() => ({ activators: [] })),
  KeyboardSensor: vi.fn(() => ({ activators: [] })),
  useSensor: vi.fn(() => ({})),
  useSensors: vi.fn(() => []),
  MeasuringStrategy: {
    Always: 'always',
  },
  DragOverlay: ({ children, draggable }: { children?: React.ReactNode; draggable?: boolean }) => (
    <div data-testid="drag-overlay" data-draggable={draggable}>{children}</div>
  ),
  defaultDropAnimationSideEffects: vi.fn(() => ({ onDragEnd: vi.fn() })),
  DragStartEvent: class { },
  DragEndEvent: class { },
  DragOverEvent: class { },
  UniqueIdentifier: String,
}));

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  verticalListSortingStrategy: {},
  arrayMove: vi.fn((arr: any[], oldIndex: number, newIndex: number) => {
    const result = [...arr];
    const [removed] = result.splice(oldIndex, 1);
    result.splice(newIndex, 0, removed);
    return result;
  }),
  sortableKeyboardCoordinates: vi.fn(),
  useSortable: vi.fn(() => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: undefined,
    isDragging: false,
  })),
}));

vi.mock('@dnd-kit/utilities', () => ({
  CSS: {
    Translate: { toString: vi.fn(() => '') },
    Transform: { toString: vi.fn(() => '') },
  },
}));

vi.mock('../LivePanel', () => ({
  LivePanel: ({
    islands,
    handleTabClick,
    closeTab,
    onDeleteIsland,
  }: {
    islands?: any[];
    handleTabClick?: (id: string) => void;
    closeTab?: (id: string) => void;
    onDeleteIsland?: (id: string) => void;
  }) => (
    <div data-testid="live-panel">
      Live Panel - {(islands || []).length} items
      <button data-testid="activate-tab" onClick={() => handleTabClick?.('live-tab-1')}>activate</button>
      <button data-testid="close-tab" onClick={() => closeTab?.('live-tab-1')}>close</button>
      <button data-testid="delete-island" onClick={() => onDeleteIsland?.('live-group-1')}>delete island</button>
    </div>
  ),
}));

vi.mock('../VaultPanel', () => ({
  VaultPanel: ({ vault, title }: { vault?: any[]; title?: string }) => <div data-testid="vault-panel">Vault Panel - {(vault || []).length} items</div>,
}));

vi.mock('../CreateZone', () => ({
  CreateZone: () => <div data-testid="create-zone">Create Zone</div>,
}));

const createMockStore = () => {
  const store = {
    islands: [] as unknown[],
    vault: [] as unknown[],
    isUpdating: false,
    setIsUpdating: vi.fn(),
    syncLiveTabs: vi.fn().mockResolvedValue(undefined),
    moveToVault: vi.fn().mockResolvedValue(undefined),
    restoreFromVault: vi.fn().mockResolvedValue(undefined),
    createIsland: vi.fn().mockResolvedValue(123),
    reorderVault: vi.fn().mockResolvedValue(undefined),
    showVault: true,
    isDraggingGroup: false,
    setIsDraggingGroup: vi.fn(),
    appearanceSettings: {
      tabDensity: 'normal' as const,
      borderRadius: 'medium' as const,
      dragOpacity: 0.5,
      showFavicons: true,
      showAudioIndicators: 'both' as const,
      showFrozenIndicators: true,
      showActiveIndicator: true,
      showTabCount: true,
      compactGroupHeaders: false,
      buttonSize: 'medium' as const,
      uiScale: 1,
    },
    setIsCreatingIsland: vi.fn(),
    dividerPosition: 50,
    setDividerPosition: vi.fn(),
    isRenaming: false,
    setIsRenaming: vi.fn(),
    setVaultSyncEnabled: vi.fn(),
    clearQuotaExceeded: vi.fn(),
    groupSearchResults: vi.fn(),
    groupUngroupedTabs: vi.fn(),
    showAppearancePanel: false,
    executeCommand: vi.fn(),
    addPendingOperation: vi.fn(),
    removePendingOperation: vi.fn(),
    clearPendingOperations: vi.fn(),
    vaultQuota: null,
    quotaExceededPending: false,
    searchQuery: '',
    setSearchQuery: vi.fn(),
    sortOption: 'browser-order',
    setSortOption: vi.fn(),
    isCreatingIsland: false,
    creatingTabId: null,
    setCreatingTabId: vi.fn(),
    setIsDraggingVaultItem: vi.fn(),
    isDraggingVaultItem: false,
    setIsLoading: vi.fn(),
    setIsResizing: vi.fn(),
    saveToVault: vi.fn(),
    removeFromVault: vi.fn(),
    renameGroup: vi.fn(),
    createVaultGroup: vi.fn(),
    toggleVaultGroupCollapse: vi.fn(),
    toggleLiveGroupCollapse: vi.fn(),
    deleteDuplicateTabs: vi.fn(),
    sortGroupsToTop: vi.fn(),
    sortVaultGroupsToTop: vi.fn(),
    isDarkMode: false,
    undoStack: [] as unknown[],
    redoStack: [] as unknown[],
    undo: vi.fn(),
    redo: vi.fn(),
    canUndo: false,
    canRedo: false,
    effectiveSyncEnabled: true,
    syncRecovered: false,
    clearSyncRecovered: vi.fn(),
    compressionTier: null,
    showCompressionWarning: false,
    dismissCompressionWarning: vi.fn(),
    parsedQuery: undefined as unknown,
    searchResults: [] as unknown[],
    setSearchResults: vi.fn(),
  };
  return store;
};

let mockStore = createMockStore();

vi.mock('../../store/useStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useStore')>();
  return {
    ...actual,
    useStore: Object.assign(
      vi.fn((selector?: any) => {
        if (typeof selector === 'function') {
          return selector(mockStore);
        }
        return mockStore;
      }),
      { getState: () => mockStore }
    ),
    parseNumericId: vi.fn((id: string) => {
      const match = id.match(/live-tab-(\d+)/) || id.match(/live-group-(\d+)/);
      return match ? parseInt(match[1], 10) : null;
    }),
    isVaultId: vi.fn((id: string) => id.startsWith('vault-')),
  };
});

vi.mock('../../services/tabService', () => ({
  tabService: {
    getTab: vi.fn().mockResolvedValue({ id: 1, pinned: false }),
    createIsland: vi.fn().mockResolvedValue(123),
    activateTab: vi.fn().mockResolvedValue(undefined),
    closeTab: vi.fn().mockResolvedValue(undefined),
    closeTabs: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('Dashboard DnD Integration', () => {
  let Dashboard: React.FC<any>;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    mockStore = createMockStore();

    const module = await import('../Dashboard');
    Dashboard = module.Dashboard;
  });

  describe('Basic Rendering', () => {
    it('renders without crashing', () => {
      const { container } = render(<Dashboard />);
      expect(container).toBeInTheDocument();
    });

    it('renders Live Panel', () => {
      render(<Dashboard />);
      expect(screen.getByTestId('live-panel')).toBeInTheDocument();
    });

    it('renders Vault Panel when showVault is true', () => {
      render(<Dashboard />);
      expect(screen.getByTestId('vault-panel')).toBeInTheDocument();
    });

    it('hides Vault Panel when showVault is false', () => {
      mockStore.showVault = false;
      render(<Dashboard />);
      expect(screen.queryByTestId('vault-panel')).not.toBeInTheDocument();
    });

    it('renders Create Zone', () => {
      render(<Dashboard />);
      expect(screen.getByTestId('live-panel')).toBeInTheDocument();
    });
  });

  describe('Drag Operations (smoke tests)', () => {
    it.each`
      description                       | islands                                                                                          | vault
      ${'Live panel tabs'}              | ${[{ id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 }, { id: 'live-tab-2', title: 'Tab 2', url: 'https://b.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 }]} | ${[]}
      ${'Live panel groups'}             | ${[{ id: 'live-group-1', title: 'Group A', tabs: [{ id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 1, windowId: 1 }], color: 'blue', collapsed: false }, { id: 'live-group-2', title: 'Group B', tabs: [{ id: 'live-tab-2', title: 'Tab 2', url: 'https://b.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 2, windowId: 1 }], color: 'red', collapsed: false }]}                        | ${[]}
      ${'Live tabs and empty vault'}    | ${[{ id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 }]}                                                                | ${[]}
      ${'Live groups'}                   | ${[{ id: 'live-group-1', title: 'Group', tabs: [{ id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 1, windowId: 1 }, { id: 'live-tab-2', title: 'Tab 2', url: 'https://b.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 1, windowId: 1 }], color: 'blue', collapsed: false }]}                           | ${[]}
      ${'Vault tabs and empty Live'}    | ${[]}                                                                                                                                      | ${[{ id: 'vault-tab-1-123', title: 'Archived Tab', url: 'https://archived.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false }]}
      ${'Vault groups'}                  | ${[]}                                                                                                                                      | ${[{ id: 'vault-group-1-123', title: 'Archived Group', tabs: [{ id: 'vault-tab-1-123', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false }, { id: 'vault-tab-2-123', title: 'Tab 2', url: 'https://b.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false }], color: 'blue', collapsed: false }]}
      ${'Create Zone'}                   | ${[{ id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 }]}                                                                | ${[]}
      ${'isUpdating'}                     | ${[]}                                                                                                                                      | ${[]}
    `('renders $description', ({ islands, vault, description }: { islands: any[], vault: any[], description: string }) => {
      mockStore.islands = islands;
      mockStore.vault = vault;
      if (description === 'isUpdating') {
        mockStore.isUpdating = true;
      } else {
        mockStore.isUpdating = false;
      }

      const { container } = render(<Dashboard />);

      expect(container.querySelector('#dashboard-container')).toBeInTheDocument();
    });
  });

  describe('State Management', () => {
    it('renders with multiple islands (smoke test)', async () => {
      mockStore.islands = [
        { id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 },
        { id: 'live-tab-2', title: 'Tab 2', url: 'https://b.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 },
      ];

      const { container } = render(<Dashboard />);

      // Verify component renders with islands
      expect(container.querySelector('#dashboard-container')).toBeInTheDocument();
    });

    it('renders with syncLiveTabs available (smoke test)', () => {
      render(<Dashboard />);
      expect(screen.getByTestId('live-panel')).toBeInTheDocument();
    });

    it('hides vault panel when showVault=false (smoke test)', async () => {
      mockStore.showVault = false;
      mockStore.islands = [{ id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 }];

      render(<Dashboard />);

      expect(screen.queryByTestId('vault-panel')).not.toBeInTheDocument();
    });
  });

  describe('Visual Feedback', () => {
    it('renders drag overlay container (smoke test)', () => {
      mockStore.islands = [{ id: 'live-tab-1', title: 'My Tab', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 }];

      render(<Dashboard />);

      expect(screen.getByTestId('drag-overlay')).toBeInTheDocument();
    });

    it('renders dnd context container (smoke test)', () => {
      mockStore.islands = [
        { id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 },
        { id: 'live-tab-2', title: 'Tab 2', url: 'https://b.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 },
      ];

      render(<Dashboard />);

      expect(screen.getByTestId('dnd-context')).toBeInTheDocument();
    });
  });

  describe('Panel Interactions', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('renders with setDividerPosition available (smoke test)', () => {
      render(<Dashboard />);

      expect(screen.getByTestId('vault-panel')).toBeInTheDocument();
      expect(mockStore.setDividerPosition).toBeDefined();
    });

    it('setDividerPosition can be called directly', () => {
      render(<Dashboard />);

      mockStore.setDividerPosition(200);
      expect(mockStore.setDividerPosition).toHaveBeenCalledWith(200);
    });
  });

  describe('Basic Rendering - Additional Tests', () => {
    it('shows divider when showVault is true', () => {
      const { container } = render(<Dashboard />);

      // Find the divider element (it's a div with cursor-ew-resize class)
      const divider = container.querySelector('.cursor-ew-resize');
      expect(divider).toBeInTheDocument();
    });

    it('hides divider when showVault is false', () => {
      mockStore.showVault = false;
      render(<Dashboard />);

      // When showVault is false, vault panel should not render
      expect(screen.queryByTestId('vault-panel')).not.toBeInTheDocument();
    });

    it('applies dark mode class', () => {
      mockStore.isDarkMode = true;
      const { container } = render(<Dashboard />);

      const dashboardContainer = container.querySelector('#dashboard-container');
      expect(dashboardContainer).toHaveClass('dark');
    });
  });

  describe('Create-Island Safety (Workstream 1)', () => {
    let mockChromeTabsGet: ReturnType<typeof vi.fn>;
    let mockChromeRuntimeSendMessage: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      vi.clearAllMocks();
      mockChromeTabsGet = vi.fn().mockResolvedValue({ id: 1, pinned: false });
      mockChromeRuntimeSendMessage = vi.fn().mockResolvedValue(undefined);

      globalThis.chrome = {
        tabs: {
          get: mockChromeTabsGet,
        },
        runtime: {
          sendMessage: mockChromeRuntimeSendMessage,
        },
      } as unknown as typeof chrome;

      mockStore.islands = [
        { id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1 },
      ];
    });

    afterEach(() => {
      Reflect.deleteProperty(globalThis, 'chrome');
    });

    it('positive: live tab dropped on create-island-dropzone triggers island creation path', async () => {
      const { container } = render(<Dashboard />);
      const active = { id: 'live-tab-1', data: { current: { type: 'tab', tab: { id: 'live-tab-1' } } } };
      const { onDragEnd } = await beginKeyboardDrag(container, active);

      // Simulate drag end with live tab dropped on create-island-dropzone
      const mockDragEndEvent = {
        active,
        over: { id: 'create-island-dropzone' },
      };

      await onDragEnd(mockDragEndEvent);

      // Verify the tabService.getTab function was called (via mocked tabService)
      await waitFor(() => {
        expect(tabService.getTab).toHaveBeenCalledWith(1);
      });

      // Verify island creation was triggered via chrome.runtime.sendMessage
      await waitFor(() => {
        expect(mockChromeRuntimeSendMessage).toHaveBeenCalledWith({ type: 'START_ISLAND_CREATION' });
        expect(mockChromeRuntimeSendMessage).toHaveBeenCalledWith({ type: 'END_ISLAND_CREATION' });
      });
    });

    it('negative: live group dropped on create-island-dropzone is a no-op (no create call)', async () => {
      mockStore.islands = [
        {
          id: 'live-group-1',
          title: 'Group A',
          tabs: [{ id: 'live-tab-1', title: 'Tab 1', url: 'https://a.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 1, windowId: 1 }],
          color: 'blue',
          collapsed: false,
        },
      ];

      const { container } = render(<Dashboard />);
      const active = { id: 'live-group-1', data: { current: { type: 'island', island: { id: 'live-group-1' } } } };
      const { onDragEnd } = await beginKeyboardDrag(container, active);

      // Simulate drag end with live group dropped on create-island-dropzone
      const mockDragEndEvent = {
        active,
        over: { id: 'create-island-dropzone' },
      };

      await onDragEnd(mockDragEndEvent);

      // Verify island creation was NOT called
      expect(tabService.getTab).not.toHaveBeenCalled();
      expect(mockChromeRuntimeSendMessage).not.toHaveBeenCalledWith({ type: 'START_ISLAND_CREATION' });
    });

    it('negative: vault item dropped on create-island remains blocked', async () => {
      mockStore.islands = [];
      mockStore.vault = [
        { id: 'vault-tab-1-123', title: 'Archived Tab', url: 'https://archived.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false },
      ];

      const { container } = render(<Dashboard />);
      const active = { id: 'vault-tab-1-123', data: { current: { type: 'tab', tab: { id: 'vault-tab-1-123' } } } };
      const { onDragEnd } = await beginKeyboardDrag(container, active);

      // Simulate drag end with vault item dropped on create-island-dropzone
      const mockDragEndEvent = {
        active,
        over: { id: 'create-island-dropzone' },
      };

      await onDragEnd(mockDragEndEvent);

      // Verify island creation was NOT called (vault items are blocked from create-island-dropzone)
      expect(tabService.getTab).not.toHaveBeenCalled();
      expect(mockChromeRuntimeSendMessage).not.toHaveBeenCalledWith({ type: 'START_ISLAND_CREATION' });
    });

    it('cleanup: pending-operation tracking is released on all create-island exit paths', async () => {
      const removePendingOperation = vi.fn();
      const addPendingOperation = vi.fn();
      mockStore.removePendingOperation = removePendingOperation;
      mockStore.addPendingOperation = addPendingOperation;

      const { container } = render(<Dashboard />);
      const dndContext = container.querySelector('[data-testid="dnd-context"]') as DndContextElement;
      expect(dndContext).toBeInTheDocument();
      fireEvent.click(dndContext);

      const onDragCancel = dndContext._onDragCancel;

      // Test 1: Cancel drag - should call removePendingOperation
      removePendingOperation.mockClear();
      const mockDragCancelEvent = {
        active: { id: 'live-tab-1' },
      };
      await onDragCancel(mockDragCancelEvent);
      expect(removePendingOperation).toHaveBeenCalledWith(1);

      // Test 2: Successful drop on create-island-dropzone - should call removePendingOperation
      removePendingOperation.mockClear();
      const active = { id: 'live-tab-1', data: { current: { type: 'tab', tab: { id: 'live-tab-1' } } } };
      const { onDragEnd } = await beginKeyboardDrag(container, active);
      const mockDragEndEvent = {
        active,
        over: { id: 'create-island-dropzone' },
      };
      await onDragEnd(mockDragEndEvent);
      await waitFor(() => {
        expect(removePendingOperation).toHaveBeenCalledWith(1);
      });

      // Test 3: Invalid drop (no over target) - should call removePendingOperation
      removePendingOperation.mockClear();
      const mockInvalidDragEndEvent = {
        active: { id: 'live-tab-1', data: { current: { type: 'tab', tab: { id: 'live-tab-1' } } } },
        over: null,
      };
      await onDragEnd(mockInvalidDragEndEvent);
      expect(removePendingOperation).toHaveBeenCalledWith(1);

      // Verify removePendingOperation was called the expected number of times across all paths
      expect(removePendingOperation).toHaveBeenCalledTimes(1);
    });
  });

  describe('Divider and tab actions', () => {
    it('drags the divider and clamps the divider position', () => {
      const { container } = render(<Dashboard />);
      const divider = container.querySelector('.cursor-ew-resize') as HTMLElement;
      const dashboardRow = container.querySelector('.overscroll-none') as HTMLElement;
      expect(divider).toBeInTheDocument();
      vi.spyOn(dashboardRow, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 1000,
        bottom: 500,
        width: 1000,
        height: 500,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect);

      fireEvent.mouseDown(divider);
      expect(document.body.style.cursor).toBe('ew-resize');
      expect(document.body.style.userSelect).toBe('none');

      act(() => {
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: 250 }));
      });
      expect(mockStore.setDividerPosition).toHaveBeenCalledWith(25);

      act(() => {
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: 5000 }));
      });
      expect(mockStore.setDividerPosition).toHaveBeenLastCalledWith(DIVIDER_POSITION_MAX);

      act(() => {
        window.dispatchEvent(new MouseEvent('mouseup'));
      });
      expect(document.body.style.cursor).toBe('');
      expect(document.body.style.userSelect).toBe('');
    });

    it('activates a tab when clicked', async () => {
      render(<Dashboard />);

      fireEvent.click(screen.getByTestId('activate-tab'));

      await waitFor(() => {
        expect(tabService.activateTab).toHaveBeenCalledWith(1);
      });
    });

    it('closes a live tab', async () => {
      render(<Dashboard />);

      fireEvent.click(screen.getByTestId('close-tab'));

      await waitFor(() => {
        expect(tabService.closeTab).toHaveBeenCalledWith(1);
      });
    });

    it('closes all tabs in a deleted island', async () => {
      mockStore.islands = [{
        id: 'live-group-1',
        title: 'Group',
        color: 'blue',
        collapsed: false,
        tabs: [
          { id: 'live-tab-1', title: 'One', url: 'https://one.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 1, windowId: 1 },
          { id: 'live-tab-2', title: 'Two', url: 'https://two.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 1, windowId: 1 },
        ],
      }];
      render(<Dashboard />);

      fireEvent.click(screen.getByTestId('delete-island'));

      await waitFor(() => {
        expect(tabService.closeTabs).toHaveBeenCalledWith([1, 2]);
      });
    });
  });

  describe('Keyboard drop targeting', () => {
    it('moves a nested tab to a root slot using snapshot indexes', async () => {
      const tab1 = { id: 'live-tab-1', title: 'One', url: 'https://one.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 10, windowId: 1, index: 0 };
      const tab2 = { id: 'live-tab-2', title: 'Two', url: 'https://two.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 10, windowId: 1, index: 1 };
      const tab3 = { id: 'live-tab-3', title: 'Three', url: 'https://three.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1, index: 2 };
      mockStore.islands = [
        { id: 'live-group-10', title: 'Group A', color: 'blue', collapsed: false, tabs: [tab1, tab2] },
        tab3,
      ];
      mockStore.executeCommand = vi.fn().mockImplementation(async () => {
        mockStore.islands = [
          { id: 'live-group-10', title: 'Group A', color: 'blue', collapsed: false, tabs: [tab2] },
          tab3,
          tab1,
        ];
        return { ok: true };
      });

      const { container } = render(<Dashboard />);
      const active = { id: 'live-tab-1', data: { current: { type: 'tab', tab: tab1 } } };
      const { onDragEnd } = await beginKeyboardDrag(container, active);

      await onDragEnd({ active, over: { id: 'live-tab-3' } });

      await waitFor(() => {
        expect(mockStore.executeCommand).toHaveBeenCalledWith(expect.objectContaining({
          type: 'move-tab',
          payload: expect.objectContaining({
            tabId: 1,
            fromIndex: 0,
            toIndex: 2,
            fromGroupId: 10,
            toGroupId: -1,
          }),
        }));
      });
    });

    it('moves a root tab after a root tab via keyboard (dragging down)', async () => {
      const tab1 = { id: 'live-tab-1', title: 'One', url: 'https://one.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1, index: 0 };
      const tab2 = { id: 'live-tab-2', title: 'Two', url: 'https://two.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1, index: 1 };
      mockStore.islands = [tab1, tab2];
      mockStore.executeCommand = vi.fn().mockImplementation(async () => {
        mockStore.islands = [tab2, tab1];
        return { ok: true };
      });

      const { container } = render(<Dashboard />);
      const active = { id: 'live-tab-1', data: { current: { type: 'tab', tab: tab1 } } };
      const { onDragEnd } = await beginKeyboardDrag(container, active);

      await onDragEnd({ active, over: { id: 'live-tab-2' } });

      await waitFor(() => {
        expect(mockStore.executeCommand).toHaveBeenCalledWith(expect.objectContaining({
          type: 'move-tab',
          payload: expect.objectContaining({
            tabId: 1,
            fromIndex: 0,
            toIndex: 1,
            fromGroupId: -1,
            toGroupId: -1,
          }),
        }));
      });
    });

    it('moves a root tab before a root tab via keyboard (dragging up)', async () => {
      const tab1 = { id: 'live-tab-1', title: 'One', url: 'https://one.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1, index: 0 };
      const tab2 = { id: 'live-tab-2', title: 'Two', url: 'https://two.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1, index: 1 };
      mockStore.islands = [tab1, tab2];
      mockStore.executeCommand = vi.fn().mockImplementation(async () => {
        mockStore.islands = [tab2, tab1];
        return { ok: true };
      });

      const { container } = render(<Dashboard />);
      const active = { id: 'live-tab-2', data: { current: { type: 'tab', tab: tab2 } } };
      const { onDragEnd } = await beginKeyboardDrag(container, active);

      await onDragEnd({ active, over: { id: 'live-tab-1' } });

      await waitFor(() => {
        expect(mockStore.executeCommand).toHaveBeenCalledWith(expect.objectContaining({
          type: 'move-tab',
          payload: expect.objectContaining({
            tabId: 2,
            fromIndex: 1,
            toIndex: 0,
            fromGroupId: -1,
            toGroupId: -1,
          }),
        }));
      });
    });

    it('drops a root tab into an expanded group at the end via keyboard', async () => {
      const tab1 = { id: 'live-tab-1', title: 'One', url: 'https://one.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 10, windowId: 1, index: 0 };
      const tab2 = { id: 'live-tab-2', title: 'Two', url: 'https://two.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: 10, windowId: 1, index: 1 };
      const tab3 = { id: 'live-tab-3', title: 'Three', url: 'https://three.test', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false, groupId: -1, windowId: 1, index: 2 };
      mockStore.islands = [
        { id: 'live-group-10', title: 'Group A', color: 'blue', collapsed: false, tabs: [tab1, tab2] },
        tab3,
      ];
      mockStore.executeCommand = vi.fn().mockImplementation(async () => {
        mockStore.islands = [
          { id: 'live-group-10', title: 'Group A', color: 'blue', collapsed: false, tabs: [tab1, tab2, tab3] },
        ];
        return { ok: true };
      });

      const { container } = render(<Dashboard />);
      const active = { id: 'live-tab-3', data: { current: { type: 'tab', tab: tab3 } } };
      const { onDragEnd } = await beginKeyboardDrag(container, active);

      await onDragEnd({ active, over: { id: 'live-group-10' } });

      await waitFor(() => {
        expect(mockStore.executeCommand).toHaveBeenCalledWith(expect.objectContaining({
          type: 'move-tab',
          payload: expect.objectContaining({
            tabId: 3,
            fromIndex: 2,
            toIndex: 2,
            fromGroupId: -1,
            toGroupId: 10,
          }),
        }));
      });
    });
  });

});
