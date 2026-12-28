import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import userEvent from '@testing-library/user-event';
import { useSortable } from '@dnd-kit/sortable';
import type { LiveItem, VaultIndicatorStyle, VaultItem } from '../../types';
import { Z_INDEX_SCALE } from '../../constants';

vi.mock('@dnd-kit/sortable', () => ({
  useSortable: vi.fn(),
  SortableContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  verticalListSortingStrategy: {},
}));

vi.mock('@dnd-kit/utilities', () => ({
  CSS: {
    Transform: {
      toString: vi.fn(() => ''),
    },
  },
}));

const mockStore = {
  appearanceSettings: {
    borderRadius: 'medium',
    buttonSize: 'medium',
    showTabCount: true,
    compactGroupHeaders: false,
    dragOpacity: 0.5,
    vaultIndicatorStyle: 'off' as VaultIndicatorStyle,
    vaultIndicatorColor: '#00d4ff',
    vaultIndicatorBorderWidth: 2,
    groupTabPaddingX: undefined as number | undefined,
    groupTabPaddingTop: undefined as number | undefined,
    groupTabPaddingBottom: undefined as number | undefined,
    groupTabGap: undefined as number | undefined,
    groupHeaderPaddingTop: undefined as number | undefined,
    groupHeaderPaddingBottom: undefined as number | undefined,
    groupHeaderPaddingLeft: undefined as number | undefined,
    groupHeaderPaddingRight: undefined as number | undefined,
    groupHeaderGap: undefined as number | undefined,
    groupBorderWidth: undefined as number | undefined,
  },
  islands: [] as LiveItem[],
  vault: [] as VaultItem[],
  parsedQuery: undefined as string | undefined,
  searchResults: undefined as { tab: unknown }[] | undefined,
  setIsRenaming: vi.fn(),
  toggleLiveGroupCollapse: vi.fn(),
  supportsGroupCollapse: true,
};

vi.mock('../../store/useStore', () => {
  const useStore = vi.fn((selector?: (state: typeof mockStore) => unknown) => selector ? selector(mockStore) : mockStore);
  (useStore as unknown as { getState: () => typeof mockStore }).getState = () => mockStore;
  return {
    useStore,
    parseNumericId: vi.fn((id: string) => {
      const match = id.match(/live-(?:tab|group)-(\d+)/);
      return match ? parseInt(match[1], 10) : null;
    }),
  };
});

vi.mock('../../services/tabService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/tabService')>();
  return {
    ...actual,
    tabService: {
      ...actual.tabService,
      ungroupTab: vi.fn(),
      updateTabGroupCollapse: vi.fn(),
      discardTabs: vi.fn(),
      duplicateIsland: vi.fn(),
      closeTabs: vi.fn(),
    },
  };
});

vi.mock('../TabCard', () => ({
  TabCard: ({ tab }: { tab: any }) => <div data-testid={`tabcard-${tab.id}`}>{tab.title}</div>,
}));

vi.mock('../ContextMenu', () => ({
  ContextMenu: ({ children, show }: { children: React.ReactNode; show: boolean }) => 
    show ? <div data-testid="context-menu">{children}</div> : null,
}));

const makeSortable = (
  overrides: Partial<{
    transform: { x: number; y: number; scaleX: number; scaleY: number } | null;
    transition: string;
    isDragging: boolean;
  }> = {}
) => ({
  attributes: {},
  listeners: {},
  setNodeRef: vi.fn(),
  transform: overrides.transform ?? null,
  transition: overrides.transition ?? '',
  isDragging: overrides.isDragging ?? false,
}) as unknown as ReturnType<typeof useSortable>;

describe('Island', () => {
  let Island: React.FC<{
    island: typeof defaultIsland;
    onTabClick?: () => void;
    onToggleCollapse?: () => void;
    onDelete?: () => void;
    onSave?: () => void;
    onNonDestructiveSave?: () => void;
    onRestore?: () => void;
    onRename?: (title: string) => void;
    isOverlay?: boolean;
    disabled?: boolean;
    isVault?: boolean;
  }>;
  let ungroupTab: typeof import('../../services/tabService').tabService.ungroupTab;
  let updateTabGroupCollapse: typeof import('../../services/tabService').tabService.updateTabGroupCollapse;
  let discardTabs: typeof import('../../services/tabService').tabService.discardTabs;
  let duplicateIsland: typeof import('../../services/tabService').tabService.duplicateIsland;
  let closeTabs: typeof import('../../services/tabService').tabService.closeTabs;

  const defaultIsland = {
    id: 'live-group-100',
    title: 'Test Island',
    color: 'cyan',
    collapsed: false,
    tabs: [
      { id: 'live-tab-1', title: 'Tab 1', url: 'a.com', favicon: '', active: false, discarded: false, windowId: 1, index: 0, groupId: 100, muted: false, pinned: false, audible: false },
      { id: 'live-tab-2', title: 'Tab 2', url: 'b.com', favicon: '', active: false, discarded: false, windowId: 1, index: 1, groupId: 100, muted: false, pinned: false, audible: false },
    ],
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    vi.mocked(useSortable).mockReturnValue(makeSortable());
    mockStore.appearanceSettings.buttonSize = 'medium';
    mockStore.appearanceSettings.borderRadius = 'medium';
    mockStore.appearanceSettings.showTabCount = true;
    mockStore.appearanceSettings.dragOpacity = 0.5;
    mockStore.appearanceSettings.vaultIndicatorStyle = 'off';
    mockStore.appearanceSettings.vaultIndicatorColor = '#00d4ff';
    mockStore.appearanceSettings.vaultIndicatorBorderWidth = 2;
    mockStore.appearanceSettings.groupTabPaddingX = undefined;
    mockStore.appearanceSettings.groupTabPaddingTop = undefined;
    mockStore.appearanceSettings.groupTabPaddingBottom = undefined;
    mockStore.appearanceSettings.groupTabGap = undefined;
    mockStore.appearanceSettings.groupHeaderPaddingTop = undefined;
    mockStore.appearanceSettings.groupHeaderPaddingBottom = undefined;
    mockStore.appearanceSettings.groupHeaderPaddingLeft = undefined;
    mockStore.appearanceSettings.groupHeaderPaddingRight = undefined;
    mockStore.appearanceSettings.groupHeaderGap = undefined;
    mockStore.appearanceSettings.groupBorderWidth = undefined;
    mockStore.appearanceSettings.compactGroupHeaders = false;
    mockStore.islands = [];
    mockStore.vault = [];
    const module = await import('../Island');
    Island = module.Island;
    const { tabService } = await import('../../services/tabService');
    ungroupTab = tabService.ungroupTab;
    updateTabGroupCollapse = tabService.updateTabGroupCollapse;
    discardTabs = tabService.discardTabs;
    duplicateIsland = tabService.duplicateIsland;
    closeTabs = tabService.closeTabs;
  });

  describe('Rendering', () => {
    it('renders island title', () => {
      render(<Island island={defaultIsland} />);

      expect(screen.getByText('Test Island')).toBeInTheDocument();
    });

    it('shows "Untitled Group" when title is empty', () => {
      render(<Island island={{ ...defaultIsland, title: '' }} />);

      expect(screen.getByText('Untitled Group')).toBeInTheDocument();
    });

    it('renders nested TabCards', () => {
      render(<Island island={defaultIsland} />);

      expect(screen.getByTestId('tabcard-live-tab-1')).toBeInTheDocument();
      expect(screen.getByTestId('tabcard-live-tab-2')).toBeInTheDocument();
    });

    it('hides tabs when collapsed=true', () => {
      render(<Island island={{ ...defaultIsland, collapsed: true }} />);

      expect(screen.queryByTestId('tabcard-live-tab-1')).not.toBeInTheDocument();
    });

    it('shows tabs when collapsed=false', () => {
      render(<Island island={defaultIsland} />);

      expect(screen.getByTestId('tabcard-live-tab-1')).toBeInTheDocument();
    });

    it('shows tab count when showTabCount=true', () => {
      render(<Island island={defaultIsland} />);

      expect(screen.getByText('2')).toBeInTheDocument();
    });

    it('hides tab count when showTabCount=false', () => {
      mockStore.appearanceSettings.showTabCount = false;
      render(<Island island={defaultIsland} />);

      expect(screen.queryByText('2')).not.toBeInTheDocument();
      mockStore.appearanceSettings.showTabCount = true;
    });

    it('applies correct border color from island.color', () => {
      const { container } = render(<Island island={{ ...defaultIsland, color: 'red' }} />);
      const header = container.firstChild?.firstChild as HTMLElement;

      expect(header.style.borderTopColor).toBe('rgb(239, 68, 68)');
    });

    it('applies button size from settings', () => {
      mockStore.appearanceSettings.buttonSize = 'large';
      const { container } = render(<Island island={defaultIsland} />);
      const collapseButton = container.querySelector('button') as HTMLElement;

      expect(collapseButton).toHaveClass('p-1.5');
    });
  });

  describe('Vault Connection Indicators', () => {
    it('marks a collapsed live group when one of its tabs is saved in the vault', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'icon';
      mockStore.vault = [{
        id: 'vault-tab-1-1',
        title: 'Saved Tab',
        url: 'a.com',
        favicon: '',
        savedAt: 1,
        originalId: 1,
      }];

      render(<Island island={{ ...defaultIsland, collapsed: true }} />);

      const marker = screen.getByTestId('vault-connection-icon');
      expect(marker).toHaveAttribute('data-status', 'in-vault');
    });

    it('marks a collapsed vault group when one of its tabs is open live', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'dot';
      mockStore.islands = [{
        id: 'live-tab-3',
        title: 'Live Tab',
        url: 'b.com',
        favicon: '',
        active: false,
        discarded: false,
        windowId: 1,
        index: 0,
        groupId: -1,
      }];

      render(<Island island={{ ...defaultIsland, collapsed: true }} isVault={true} />);

      expect(screen.getByTestId('vault-connection-dot')).toHaveAttribute('data-status', 'open-live');
    });

    it('does not mark an expanded group header', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'icon';
      mockStore.vault = [{
        id: 'vault-tab-1-1',
        title: 'Saved Tab',
        url: 'a.com',
        favicon: '',
        savedAt: 1,
        originalId: 1,
      }];

      render(<Island island={defaultIsland} />);

      expect(screen.queryByTestId('vault-connection-icon')).not.toBeInTheDocument();
    });

    it('uses the configured border on a collapsed group header', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'border';
      mockStore.appearanceSettings.vaultIndicatorColor = '#abcdef';
      mockStore.appearanceSettings.vaultIndicatorBorderWidth = 4;
      mockStore.vault = [{
        id: 'vault-tab-1-1',
        title: 'Saved Tab',
        url: 'a.com',
        favicon: '',
        savedAt: 1,
        originalId: 1,
      }];

      render(<Island island={{ ...defaultIsland, collapsed: true }} />);

      const border = screen.getByTestId('vault-connection-border');
      expect(border.style.borderWidth).toBe('4px');
      expect(border.style.borderColor).toBe('rgb(171, 205, 239)');
    });
  });

  describe('Collapse Toggle', () => {
    it('calls onToggleCollapse when chevron clicked', async () => {
      const onToggleCollapse = vi.fn();
      const { container } = render(<Island island={defaultIsland} onToggleCollapse={onToggleCollapse} />);
      const chevron = container.querySelector('button') as HTMLElement;

      expect(chevron).toBeInTheDocument();
      await userEvent.click(chevron);

      expect(onToggleCollapse).toHaveBeenCalledTimes(1);
    });

    it('does not call onToggleCollapse when isOverlay=true', async () => {
      const onToggleCollapse = vi.fn();
      const { container } = render(<Island island={defaultIsland} onToggleCollapse={onToggleCollapse} isOverlay={true} />);
      const chevron = container.querySelector('button') as HTMLElement;

      await userEvent.click(chevron);

      expect(onToggleCollapse).not.toHaveBeenCalled();
    });

    it('shows ChevronRight when collapsed', () => {
      const { container } = render(<Island island={{ ...defaultIsland, collapsed: true }} />);

      expect(container.querySelector('svg.lucide-chevron-right')).toBeInTheDocument();
      expect(container.querySelector('svg.lucide-chevron-down')).not.toBeInTheDocument();
    });

    it('shows ChevronDown when expanded', () => {
      const { container } = render(<Island island={defaultIsland} />);

      expect(container.querySelector('svg.lucide-chevron-down')).toBeInTheDocument();
      expect(container.querySelector('svg.lucide-chevron-right')).not.toBeInTheDocument();
    });
  });

  describe('Rename', () => {
    it('enters edit mode on double-click', async () => {
      const onRename = vi.fn();
      render(<Island island={defaultIsland} onRename={onRename} />);

      const title = screen.getByText('Test Island');
      await userEvent.dblClick(title);

      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });

    it('calls onRename with new title on blur', async () => {
      const onRename = vi.fn();
      render(<Island island={defaultIsland} onRename={onRename} />);

      const title = screen.getByText('Test Island');
      await userEvent.dblClick(title);

      const input = screen.getByRole('textbox');
      await userEvent.clear(input);
      await userEvent.type(input, 'New Title');
      fireEvent.blur(input);

      expect(onRename).toHaveBeenCalledWith('New Title');
    });

    it('calls onRename with new title on Enter', async () => {
      const onRename = vi.fn();
      render(<Island island={defaultIsland} onRename={onRename} />);

      const title = screen.getByText('Test Island');
      await userEvent.dblClick(title);

      const input = screen.getByRole('textbox');
      await userEvent.clear(input);
      await userEvent.type(input, 'New Title{enter}');

      expect(onRename).toHaveBeenCalledWith('New Title');
    });

    it('cancels edit on Escape', async () => {
      const onRename = vi.fn();
      render(<Island island={defaultIsland} onRename={onRename} />);

      const title = screen.getByText('Test Island');
      await userEvent.dblClick(title);

      const input = screen.getByRole('textbox');
      await userEvent.type(input, '{escape}');

      expect(onRename).not.toHaveBeenCalled();
    });

    it('disables DnD when editing', async () => {
      render(<Island island={defaultIsland} onRename={vi.fn()} />);

      const title = screen.getByText('Test Island');
      await userEvent.dblClick(title);

      expect(screen.getByRole('textbox')).toBeInTheDocument();
      expect(vi.mocked(useSortable)).toHaveBeenLastCalledWith(expect.objectContaining({ disabled: true }));
    });

    it('trims whitespace from title', async () => {
      const onRename = vi.fn();
      render(<Island island={defaultIsland} onRename={onRename} />);

      const title = screen.getByText('Test Island');
      await userEvent.dblClick(title);

      const input = screen.getByRole('textbox');
      await userEvent.clear(input);
      await userEvent.type(input, '  New Title  {enter}');

      expect(onRename).toHaveBeenCalledWith('New Title');
    });

    it('does not call onRename if title unchanged', async () => {
      const onRename = vi.fn();
      render(<Island island={defaultIsland} onRename={onRename} />);

      const title = screen.getByText('Test Island');
      await userEvent.dblClick(title);

      const input = screen.getByRole('textbox');
      fireEvent.blur(input);

      expect(onRename).not.toHaveBeenCalled();
    });
  });

  describe('Delete', () => {
    it('calls onDelete when delete button clicked', async () => {
      const onDelete = vi.fn();
      render(<Island island={defaultIsland} onDelete={onDelete} />);

      const deleteButton = screen.getByTitle('Delete');
      await userEvent.click(deleteButton);

      expect(onDelete).toHaveBeenCalled();
    });

    it('shows correct tooltip for vault vs live', () => {
      const { rerender } = render(<Island island={defaultIsland} onDelete={vi.fn()} />);

      expect(screen.getByTitle('Delete')).toBeInTheDocument();

      rerender(<Island island={defaultIsland} onDelete={vi.fn()} isVault={true} />);
      expect(screen.getByTitle('Delete from Vault')).toBeInTheDocument();
    });
  });

  describe('Save/Restore', () => {
    it('calls onNonDestructiveSave when ND save clicked', async () => {
      const onNonDestructiveSave = vi.fn();
      render(<Island island={defaultIsland} onNonDestructiveSave={onNonDestructiveSave} />);

      const saveButton = screen.getByTitle('Save to Vault (Keep Live)');
      await userEvent.click(saveButton);

      expect(onNonDestructiveSave).toHaveBeenCalled();
    });

    it('calls onRestore when restore clicked (vault)', async () => {
      const onRestore = vi.fn();
      render(<Island island={defaultIsland} onRestore={onRestore} isVault={true} />);

      const restoreButton = screen.getByTitle('Open in Current Window');
      await userEvent.click(restoreButton);

      expect(onRestore).toHaveBeenCalled();
    });

    it('hides save button when isVault=true', () => {
      render(<Island island={defaultIsland} onSave={vi.fn()} isVault={true} />);

      expect(screen.queryByTitle('Save to Vault (Keep Live)')).not.toBeInTheDocument();
    });

    it('hides restore button when isVault=false', () => {
      render(<Island island={defaultIsland} onRestore={vi.fn()} />);

      expect(screen.queryByTitle('Open in Current Window')).not.toBeInTheDocument();
    });
  });

  describe('Ungroup', () => {
    it('calls ungroupTab when ungroup button clicked', async () => {
      render(<Island island={defaultIsland} />);

      const ungroupButton = screen.getByTitle('Ungroup All');
      await userEvent.click(ungroupButton);

      expect(ungroupTab).toHaveBeenCalledWith([1, 2]);
    });

    it('parses tab IDs correctly', async () => {
      render(<Island island={defaultIsland} />);

      const ungroupButton = screen.getByTitle('Ungroup All');
      await userEvent.click(ungroupButton);

      expect(ungroupTab).toHaveBeenCalled();
    });
  });

  describe('Context Menu', () => {
    it('shows context menu on right-click', () => {
      render(<Island island={defaultIsland} />);

      const header = screen.getByText('Test Island');
      fireEvent.contextMenu(header);

      expect(screen.getByTestId('context-menu')).toBeInTheDocument();
    });

    it('hides context menu when isOverlay=true', () => {
      render(<Island island={defaultIsland} isOverlay={true} />);

      const header = screen.getByText('Test Island');
      fireEvent.contextMenu(header);

      expect(screen.queryByTestId('context-menu')).not.toBeInTheDocument();
    });

    it('contains rename option', () => {
      render(<Island island={defaultIsland} />);

      const header = screen.getByText('Test Island');
      fireEvent.contextMenu(header);

      expect(screen.getByText('RENAME')).toBeInTheDocument();
    });

    it('contains duplicate option', () => {
      render(<Island island={defaultIsland} />);

      const header = screen.getByText('Test Island');
      fireEvent.contextMenu(header);

      expect(screen.getByText('DUPLICATE GROUP')).toBeInTheDocument();
    });

    it('contains ungroup all option', () => {
      render(<Island island={defaultIsland} />);

      const header = screen.getByText('Test Island');
      fireEvent.contextMenu(header);

      expect(screen.getByText('UNGROUP ALL')).toBeInTheDocument();
    });

    it('contains freeze all option', () => {
      render(<Island island={defaultIsland} />);

      const header = screen.getByText('Test Island');
      fireEvent.contextMenu(header);

      expect(screen.getByText('FREEZE ALL')).toBeInTheDocument();
    });

    it('contains save to vault option', () => {
      render(<Island island={defaultIsland} onNonDestructiveSave={vi.fn()} />);

      const header = screen.getByText('Test Island');
      fireEvent.contextMenu(header);

      expect(screen.getByText('SAVE TO VAULT')).toBeInTheDocument();
    });

    it('hides ungroup/freeze when isVault=true', () => {
      render(<Island island={defaultIsland} isVault={true} />);

      const header = screen.getByText('Test Island');
      fireEvent.contextMenu(header);

      expect(screen.queryByText('UNGROUP ALL')).not.toBeInTheDocument();
      expect(screen.queryByText('FREEZE ALL')).not.toBeInTheDocument();
    });
  });

  describe('Close other tabs confirmation', () => {
    it('revalidates candidate tabs against current state on confirm', () => {
      const tab3 = { ...defaultIsland.tabs[0], id: 'live-tab-3', title: 'Tab 3', pinned: false };
      const tab4 = { ...defaultIsland.tabs[0], id: 'live-tab-4', title: 'Tab 4', pinned: false };
      const tab5 = { ...defaultIsland.tabs[0], id: 'live-tab-5', title: 'Tab 5', pinned: false };
      mockStore.islands = [defaultIsland, tab3, tab4, tab5] as LiveItem[];

      render(<Island island={defaultIsland} />);
      fireEvent.contextMenu(screen.getByText('Test Island'));
      fireEvent.click(screen.getByRole('button', { name: /CLOSE OTHER TABS/ }));

      // While the dialog is open, tab 3 becomes pinned and tab 4 moves into this group.
      mockStore.islands = [
        { ...defaultIsland, tabs: [...defaultIsland.tabs, tab4] },
        { ...tab3, pinned: true },
        tab5,
      ] as LiveItem[];

      fireEvent.click(screen.getByRole('button', { name: 'Close Tabs' }));

      expect(closeTabs).toHaveBeenCalledTimes(1);
      expect(closeTabs).toHaveBeenCalledWith([5]);
    });
  });

  describe('Styling', () => {
    it('applies default horizontal and vertical padding to expanded group tabs container', () => {
      render(<Island island={defaultIsland} />);

      const expandedContainer = screen.getByTestId('tabcard-live-tab-1').parentElement?.parentElement as HTMLElement;
      expect(expandedContainer.className).not.toContain('p-2');
      expect(expandedContainer.style.paddingLeft).toBe('8px');
      expect(expandedContainer.style.paddingRight).toBe('8px');
      expect(expandedContainer.style.paddingTop).toBe('8px');
      expect(expandedContainer.style.paddingBottom).toBe('8px');
    });

    it('uses custom group tab padding on normal and overlay containers', () => {
      mockStore.appearanceSettings.groupTabPaddingX = 16;
      mockStore.appearanceSettings.groupTabPaddingTop = 12;
      mockStore.appearanceSettings.groupTabPaddingBottom = 4;

      const { rerender } = render(<Island island={defaultIsland} />);
      const normalContainer = screen.getByTestId('tabcard-live-tab-1').parentElement?.parentElement as HTMLElement;
      expect(normalContainer.style.paddingLeft).toBe('16px');
      expect(normalContainer.style.paddingRight).toBe('16px');
      expect(normalContainer.style.paddingTop).toBe('12px');
      expect(normalContainer.style.paddingBottom).toBe('4px');

      rerender(<Island island={defaultIsland} isOverlay={true} />);
      const overlayContainer = screen.getByTestId('tabcard-live-tab-1').parentElement?.parentElement as HTMLElement;
      expect(overlayContainer.style.paddingLeft).toBe('16px');
      expect(overlayContainer.style.paddingRight).toBe('16px');
      expect(overlayContainer.style.paddingTop).toBe('12px');
      expect(overlayContainer.style.paddingBottom).toBe('4px');
    });

    it('applies custom group tab gap, header padding, header gap, and border width', () => {
      mockStore.appearanceSettings.groupTabGap = 10;
      mockStore.appearanceSettings.groupHeaderPaddingTop = 5;
      mockStore.appearanceSettings.groupHeaderPaddingBottom = 6;
      mockStore.appearanceSettings.groupHeaderPaddingLeft = 14;
      mockStore.appearanceSettings.groupHeaderPaddingRight = 15;
      mockStore.appearanceSettings.groupHeaderGap = 9;
      mockStore.appearanceSettings.groupBorderWidth = 3;

      const { container } = render(<Island island={defaultIsland} />);
      const header = container.firstChild?.firstChild as HTMLElement;
      const tabList = screen.getByTestId('tabcard-live-tab-1').parentElement as HTMLElement;
      const tabsContainer = tabList.parentElement as HTMLElement;

      expect(header.style.gap).toBe('9px');
      expect(header.style.paddingTop).toBe('5px');
      expect(header.style.paddingBottom).toBe('6px');
      expect(header.style.paddingLeft).toBe('14px');
      expect(header.style.paddingRight).toBe('15px');
      expect(header.style.borderTopWidth).toBe('3px');
      expect(tabsContainer.style.borderLeftWidth).toBe('3px');
      expect(tabList.style.gap).toBe('10px');
    });

    it('falls back to compact defaults when compactGroupHeaders is true and header padding is not set', () => {
      mockStore.appearanceSettings.compactGroupHeaders = true;

      const { container } = render(<Island island={defaultIsland} />);
      const header = container.firstChild?.firstChild as HTMLElement;

      expect(header.style.paddingTop).toBe('4px');
      expect(header.style.paddingBottom).toBe('4px');
      expect(header.style.paddingLeft).toBe('8px');
      expect(header.style.paddingRight).toBe('8px');
    });

    it('applies overlay styles when isOverlay=true', () => {
      const { container } = render(<Island island={defaultIsland} isOverlay={true} />);
      const wrapper = container.firstChild as HTMLElement;

      expect(wrapper).toHaveClass('z-[9999]', 'scale-105');
      expect(wrapper.style.zIndex).toBe(String(Z_INDEX_SCALE.dragOverlay));
    });

    it('applies drag opacity from settings', () => {
      vi.mocked(useSortable).mockReturnValue(makeSortable({ isDragging: true }));
      mockStore.appearanceSettings.dragOpacity = 0.7;
      const { container } = render(<Island island={defaultIsland} />);

      expect((container.firstChild as HTMLElement).style.opacity).toBe('0.7');
    });
  });

  describe('DnD Integration', () => {
    it('provides correct sortable id', () => {
      render(<Island island={defaultIsland} />);

      expect(useSortable).toHaveBeenCalledWith(expect.objectContaining({ id: defaultIsland.id }));
    });

    it('includes island data in sortable', () => {
      render(<Island island={defaultIsland} />);

      expect(useSortable).toHaveBeenCalledWith(expect.objectContaining({
        data: { type: 'island', island: defaultIsland },
      }));
    });

    it('disables sortable when disabled=true', () => {
      render(<Island island={defaultIsland} disabled={true} />);

      expect(useSortable).toHaveBeenCalledWith(expect.objectContaining({ disabled: true }));
    });
  });
});
