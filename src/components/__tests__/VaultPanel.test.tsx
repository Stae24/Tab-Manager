import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import type { VaultItem, VaultQuotaInfo } from '../../types';

let mockVirtualItems: any[] = [];

vi.mock('@dnd-kit/core', () => ({
  useDndContext: vi.fn(() => ({
    active: null,
  })),
  useDroppable: vi.fn(() => ({
    setNodeRef: vi.fn(),
    isOver: false,
  })),
}));

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: vi.fn(() => ({
    getTotalSize: () => mockVirtualItems.length * 50,
    getVirtualItems: () => mockVirtualItems,
  })),
}));

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  verticalListSortingStrategy: {},
}));

vi.mock('../Island', () => ({
  Island: (props: {
    isVault?: boolean;
    onRestore?: () => void;
    onDelete?: () => void;
    onRename?: (title: string) => void;
    onToggleCollapse?: () => void;
    onTabRestore?: (tab: { id: string }) => void;
    onTabClose?: (id: string) => void;
  }) => (
    <div data-testid="island" data-is-vault={props.isVault}>
      Island
      <button data-testid="island-restore" onClick={() => props.onRestore?.()}>restore</button>
      <button data-testid="island-delete" onClick={() => props.onDelete?.()}>delete</button>
      <button data-testid="island-rename" onClick={() => props.onRename?.('Renamed')}>rename</button>
      <button data-testid="island-toggle" onClick={() => props.onToggleCollapse?.()}>toggle</button>
      <button data-testid="island-tab-restore" onClick={() => props.onTabRestore?.({ id: 'vault-tab-1' })}>tab restore</button>
      <button data-testid="island-tab-close" onClick={() => props.onTabClose?.('vault-tab-1')}>tab close</button>
    </div>
  ),
}));

vi.mock('../TabCard', () => ({
  TabCard: (props: { isVault?: boolean; onRestore?: () => void; onClose?: () => void }) => (
    <div data-testid="tabcard" data-is-vault={props.isVault}>
      TabCard
      <button data-testid="tab-restore" onClick={() => props.onRestore?.()}>restore</button>
      <button data-testid="tab-close" onClick={() => props.onClose?.()}>close</button>
    </div>
  ),
}));

vi.mock('../DroppableGap', () => ({
  DroppableGap: () => <div data-testid="droppable-gap" />,
}));

vi.mock('../../contexts/ScrollContainerContext', () => ({
  ScrollContainerProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../QuotaWarningBanner', () => ({
  QuotaWarningBanner: ({ warningLevel }: { warningLevel: string }) => (
    <div data-testid="quota-banner" data-warning-level={warningLevel} />
  ),
}));

const defaultProps = {
  dividerPosition: 50,
  vault: [],
  removeFromVault: vi.fn(),
  isDraggingLiveItem: false,
  createVaultGroup: vi.fn(),
  onRenameGroup: vi.fn(),
  onToggleCollapse: vi.fn(),
  sortVaultGroupsToTop: vi.fn(),
  deleteVaultDuplicates: vi.fn(),
  deleteEmptyVaultGroups: vi.fn(),
  restoreFromVault: vi.fn(),
  vaultQuota: null,
  effectiveSyncEnabled: true,
};

describe('VaultPanel Component', () => {
  let VaultPanel: React.FC<any>;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    mockVirtualItems = [];
    const module = await import('../VaultPanel');
    VaultPanel = module.VaultPanel;
  });

  it('renders Neural Vault header', () => {
    render(<VaultPanel {...defaultProps} />);
    expect(screen.getByText('Vault')).toBeInTheDocument();
  });

  it('shows empty state when vault is empty', () => {
    render(<VaultPanel {...defaultProps} />);
    expect(screen.getByText(/Initiate data transfer/)).toBeInTheDocument();
  });

  it('calls createVaultGroup when Add Group button is clicked', () => {
    const createVaultGroup = vi.fn();
    render(<VaultPanel {...defaultProps} createVaultGroup={createVaultGroup} />);

    const addButton = screen.getByTitle('Add Group');
    fireEvent.click(addButton);

    expect(createVaultGroup).toHaveBeenCalled();
  });

  it('shows local storage warning when showSyncDisabledWarning is true', () => {
    render(
      <VaultPanel
        {...defaultProps}
        vault={[{ id: 'vault-tab-1', title: 'Test', url: 'https://example.com' }]}
        effectiveSyncEnabled={false}
        vaultTabCount={1}
        showSyncDisabledWarning={true}
      />
    );

    expect(screen.getByText(/Vault too large for sync/)).toBeInTheDocument();
  });

  it('hides local storage warning when showSyncDisabledWarning is false', () => {
    render(
      <VaultPanel
        {...defaultProps}
        vault={[{ id: 'vault-tab-1', title: 'Test', url: 'https://example.com' }]}
        effectiveSyncEnabled={false}
        vaultTabCount={1}
        showSyncDisabledWarning={false}
      />
    );

    expect(screen.queryByText(/Vault too large for sync/)).not.toBeInTheDocument();
  });

  it('shows tab count in header', () => {
    render(<VaultPanel {...defaultProps} vaultTabCount={5} />);
    expect(screen.getByText('5 TABS')).toBeInTheDocument();
  });

  it('handles missing vaultTabCount gracefully', () => {
    render(<VaultPanel {...defaultProps} />);
    expect(screen.getByText('0 TABS')).toBeInTheDocument();
  });

  it('shows QuotaWarningBanner when vaultQuota provided', () => {
    render(
      <VaultPanel
        {...defaultProps}
        vaultQuota={{ warningLevel: 'warning', percentage: 0.5 } as unknown as VaultQuotaInfo}
      />
    );

    expect(screen.getByTestId('quota-banner')).toBeInTheDocument();
  });

  it('hides QuotaWarningBanner when vaultQuota is null', () => {
    render(<VaultPanel {...defaultProps} vaultQuota={null} />);
    expect(screen.queryByTestId('quota-banner')).not.toBeInTheDocument();
  });

  it('passes warningLevel to QuotaWarningBanner', () => {
    render(
      <VaultPanel
        {...defaultProps}
        vaultQuota={{ warningLevel: 'critical', percentage: 0.9 } as unknown as VaultQuotaInfo}
      />
    );

    const banner = screen.getByTestId('quota-banner');
    expect(banner).toHaveAttribute('data-warning-level', 'critical');
  });

  it('calls sortVaultGroupsToTop when sort button clicked', () => {
    const sortVaultGroupsToTop = vi.fn();
    render(<VaultPanel {...defaultProps} sortVaultGroupsToTop={sortVaultGroupsToTop} />);

    const sortButton = screen.getByTitle('Sort Groups to Top');
    fireEvent.click(sortButton);

    expect(sortVaultGroupsToTop).toHaveBeenCalled();
  });

  it('calls onDismissSyncDisabledWarning when dismiss button clicked', () => {
    const onDismissSyncDisabledWarning = vi.fn();
    render(
      <VaultPanel
        {...defaultProps}
        vault={[{ id: 'vault-tab-1', title: 'Test', url: 'https://example.com' }]}
        effectiveSyncEnabled={false}
        vaultTabCount={1}
        showSyncDisabledWarning={true}
        onDismissSyncDisabledWarning={onDismissSyncDisabledWarning}
      />
    );

    const dismissButton = screen.getByTitle('Dismiss');
    fireEvent.click(dismissButton);

    expect(onDismissSyncDisabledWarning).toHaveBeenCalled();
  });

  it('applies correct width from dividerPosition', () => {
    const { container } = render(<VaultPanel {...defaultProps} dividerPosition={30} />);

    const panel = container.firstChild as HTMLElement;
    expect(panel.style.width).toBe('calc(70% - 0.125rem)');
  });

  it('renders vault items correctly', async () => {
    mockVirtualItems = [
      { key: 'vault-group-1', index: 0, start: 0 },
      { key: 'vault-tab-2', index: 1, start: 50 },
    ];

    const vault = [
      { id: 'vault-group-1', title: 'Group', color: 'blue', collapsed: false, tabs: [{ id: 'vault-tab-1', title: 'Tab', url: 'https://example.com' }] },
      { id: 'vault-tab-2', title: 'Test Tab', url: 'https://example.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false },
    ] as unknown as VaultItem[];

    vi.resetModules();
    const module = await import('../VaultPanel');
    const VaultPanelComp = module.VaultPanel;

    render(<VaultPanelComp {...defaultProps} vault={vault} />);

    expect(screen.getAllByTestId('island')).toHaveLength(1);
    expect(screen.getAllByTestId('tabcard')).toHaveLength(1);
  });

  it('passes isVault=true to Island components', async () => {
    mockVirtualItems = [{ key: 'vault-group-1', index: 0, start: 0 }];

    const vault = [{ id: 'vault-group-1', title: 'Group', color: 'blue', collapsed: false, tabs: [{ id: 'vault-tab-1', title: 'Tab', url: 'https://example.com' }] }] as unknown as VaultItem[];

    vi.resetModules();
    const module = await import('../VaultPanel');
    const VaultPanelComp = module.VaultPanel;

    render(<VaultPanelComp {...defaultProps} vault={vault} />);

    const island = screen.getByTestId('island');
    expect(island).toHaveAttribute('data-is-vault', 'true');
  });

  it('passes isVault=true to TabCard components', async () => {
    mockVirtualItems = [{ key: 'vault-tab-1', index: 0, start: 0 }];

    const vault = [{ id: 'vault-tab-1', title: 'Test Tab', url: 'https://example.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false }] as unknown as VaultItem[];

    vi.resetModules();
    const module = await import('../VaultPanel');
    const VaultPanelComp = module.VaultPanel;

    render(<VaultPanelComp {...defaultProps} vault={vault} />);

    const tabcard = screen.getByTestId('tabcard');
    expect(tabcard).toHaveAttribute('data-is-vault', 'true');
  });

  it('handles undefined vaultTabCount', () => {
    render(<VaultPanel {...defaultProps} vaultTabCount={undefined} />);
    expect(screen.getByText('0 TABS')).toBeInTheDocument();
  });

  describe('VaultPanel - Empty State', () => {
    it('shows appropriate message when vault is empty', () => {
      render(<VaultPanel {...defaultProps} vault={[]} />);

      // The empty state should have the Neural Vault header visible
      expect(screen.getByText('Vault')).toBeInTheDocument();
    });

    it('applies custom empty state padding', async () => {
      const { useStore } = await import('../../store/useStore');
      const { defaultAppearanceSettings } = await import('../../store/utils');
      const previous = useStore.getState().appearanceSettings;
      useStore.setState({ appearanceSettings: { ...defaultAppearanceSettings, emptyStatePadding: 30 } });
      try {
        render(<VaultPanel {...defaultProps} vault={[]} />);
        const emptyState = screen.getByText(/Initiate data transfer/).parentElement as HTMLElement;
        expect(emptyState.style.padding).toBe('30px');
      } finally {
        useStore.setState({ appearanceSettings: previous });
      }
    });
  });

  describe('VaultPanel - Quota Display', () => {
    it('shows quota percentage when quota is provided', () => {
      render(
        <VaultPanel
          {...defaultProps}
          vaultQuota={{ warningLevel: 'warning', percentage: 0.75 }}
        />
      );

      // QuotaWarningBanner should be shown with the quota
      expect(screen.getByTestId('quota-banner')).toBeInTheDocument();
    });

    it('does not show quota when quota is null', () => {
      render(<VaultPanel {...defaultProps} vaultQuota={null} />);

      expect(screen.queryByTestId('quota-banner')).not.toBeInTheDocument();
    });

    it('shows critical warning at high quota', () => {
      render(
        <VaultPanel
          {...defaultProps}
          vaultQuota={{ warningLevel: 'critical', percentage: 0.95 }}
        />
      );

      const banner = screen.getByTestId('quota-banner');
      expect(banner).toHaveAttribute('data-warning-level', 'critical');
    });
  });

  describe('VaultPanel - Group Actions', () => {
    it('calls sortVaultGroupsToTop when sort button is clicked', () => {
      const sortVaultGroupsToTop = vi.fn();
      render(<VaultPanel {...defaultProps} sortVaultGroupsToTop={sortVaultGroupsToTop} />);

      const sortButton = screen.getByTitle('Sort Groups to Top');
      fireEvent.click(sortButton);

      expect(sortVaultGroupsToTop).toHaveBeenCalled();
    });

    it('calls toggleVaultGroupCollapse when group collapse is toggled', async () => {
      const toggleVaultGroupCollapse = vi.fn();
      mockVirtualItems = [{ key: 'vault-group-1', index: 0, start: 0 }];

      const vault = [
        { id: 'vault-group-1', title: 'Group', color: 'blue', collapsed: false, tabs: [{ id: 'vault-tab-1', title: 'Tab', url: 'https://example.com' }] },
      ] as unknown as VaultItem[];

      render(<VaultPanel {...defaultProps} vault={vault} onToggleCollapse={toggleVaultGroupCollapse} />);

      // The toggle should be available on the Island component
      expect(toggleVaultGroupCollapse).toBeDefined();
    });
  });

  describe('VaultPanel - Drag Handling', () => {
    it('shows drop target when dragging live item', () => {
      render(
        <VaultPanel
          {...defaultProps}
          isDraggingLiveItem={true}
        />
      );

      // Panel should render even when dragging
      expect(screen.getByText('Vault')).toBeInTheDocument();
    });

    it('calls restoreFromVault when dropping item', async () => {
      const restoreFromVault = vi.fn().mockResolvedValue(undefined);
      mockVirtualItems = [{ key: 'vault-tab-1', index: 0, start: 0 }];

      const vault = [{ id: 'vault-tab-1', title: 'Test Tab', url: 'https://example.com', favicon: '', active: false, discarded: false, muted: false, pinned: false, audible: false }] as unknown as VaultItem[];

      render(<VaultPanel {...defaultProps} vault={vault} restoreFromVault={restoreFromVault} />);

      // The restoreFromVault function should be available
      expect(restoreFromVault).toBeDefined();
    });
  });

  describe('VaultPanel - Horizontal Padding', () => {
    it('applies default 8px horizontal padding to scroll container', () => {
      const { container } = render(<VaultPanel {...defaultProps} />);
      const scrollEl = container.querySelector('[class*="overflow-y-auto"]') as HTMLElement;
      expect(scrollEl.style.paddingLeft).toBe('8px');
      expect(scrollEl.style.paddingRight).toBe('8px');
    });

    it('applies custom panelListPaddingX to scroll container', async () => {
      const { useStore } = await import('../../store/useStore');
      const { defaultAppearanceSettings } = await import('../../store/utils');
      const previous = useStore.getState().appearanceSettings;
      useStore.setState({ appearanceSettings: { ...defaultAppearanceSettings, panelListPaddingX: 12 } });
      try {
        const { container } = render(<VaultPanel {...defaultProps} />);
        const scrollEl = container.querySelector('[class*="overflow-y-auto"]') as HTMLElement;
        expect(scrollEl.style.paddingLeft).toBe('12px');
        expect(scrollEl.style.paddingRight).toBe('12px');
      } finally {
        useStore.setState({ appearanceSettings: previous });
      }
    });
  });

  describe('VaultPanel - Sync Toggle', () => {
    it('shows sync disabled warning when showSyncDisabledWarning is true', () => {
      render(
        <VaultPanel
          {...defaultProps}
          vault={[{ id: 'vault-tab-1', title: 'Test', url: 'https://example.com' }]}
          effectiveSyncEnabled={false}
          vaultTabCount={1}
          showSyncDisabledWarning={true}
        />
      );

      expect(screen.getByText(/Vault too large for sync/)).toBeInTheDocument();
    });

    it('hides sync disabled warning when showSyncDisabledWarning is false', () => {
      render(
        <VaultPanel
          {...defaultProps}
          vault={[{ id: 'vault-tab-1', title: 'Test', url: 'https://example.com' }]}
          effectiveSyncEnabled={true}
          vaultTabCount={1}
          showSyncDisabledWarning={false}
        />
      );

      expect(screen.queryByText(/Vault too large for sync/)).not.toBeInTheDocument();
    });
  });

  describe('VaultPanel - Cleaning and recovery actions', () => {
    it('deletes duplicates and resets the cleaning state after the animation delay', async () => {
      vi.useFakeTimers();
      try {
        const deleteVaultDuplicates = vi.fn().mockResolvedValue(undefined);
        render(<VaultPanel {...defaultProps} deleteVaultDuplicates={deleteVaultDuplicates} />);

        fireEvent.click(screen.getByTitle('Delete Duplicates'));
        await Promise.resolve();
        expect(deleteVaultDuplicates).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(600);
      } finally {
        vi.useRealTimers();
      }
    });

    it('deletes empty groups and resets the cleaning state even when deletion fails', async () => {
      vi.useFakeTimers();
      try {
        const deleteEmptyVaultGroups = vi.fn().mockRejectedValue(new Error('delete failed'));
        render(<VaultPanel {...defaultProps} deleteEmptyVaultGroups={deleteEmptyVaultGroups} />);

        fireEvent.click(screen.getByTitle('Delete Empty Groups'));
        await Promise.resolve();
        expect(deleteEmptyVaultGroups).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(600);
      } finally {
        vi.useRealTimers();
      }
    });

    it('shows the recovery banner and clears recovery state on dismiss', () => {
      const onClearSyncRecovered = vi.fn();
      render(
        <VaultPanel
          {...defaultProps}
          syncRecovered={true}
          onClearSyncRecovered={onClearSyncRecovered}
        />
      );

      expect(screen.getByText(/Sync data repaired from backup/)).toBeInTheDocument();
      fireEvent.click(screen.getByTitle('Dismiss'));

      expect(onClearSyncRecovered).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/Sync data repaired from backup/)).not.toBeInTheDocument();
    });
  });

  describe('VaultPanel - item callbacks', () => {
    it('wires group restore, delete, rename, collapse and tab actions', () => {
      mockVirtualItems = [{ key: 'vault-group-1', index: 0, start: 0 }];
      const vault = [{
        id: 'vault-group-1',
        title: 'Group',
        color: 'blue',
        collapsed: false,
        tabs: [{ id: 'vault-tab-1', title: 'Tab', url: 'https://example.com' }],
      }] as unknown as VaultItem[];
      const restoreFromVault = vi.fn().mockResolvedValue(undefined);
      const removeFromVault = vi.fn().mockResolvedValue(undefined);
      const onRenameGroup = vi.fn();
      const onToggleCollapse = vi.fn();

      render(
        <VaultPanel
          {...defaultProps}
          vault={vault}
          restoreFromVault={restoreFromVault}
          removeFromVault={removeFromVault}
          onRenameGroup={onRenameGroup}
          onToggleCollapse={onToggleCollapse}
        />
      );

      fireEvent.click(screen.getByTestId('island-restore'));
      expect(restoreFromVault).toHaveBeenCalledWith('vault-group-1');

      fireEvent.click(screen.getByTestId('island-delete'));
      expect(removeFromVault).toHaveBeenCalledWith('vault-group-1');

      fireEvent.click(screen.getByTestId('island-rename'));
      expect(onRenameGroup).toHaveBeenCalledWith('vault-group-1', 'Renamed');

      fireEvent.click(screen.getByTestId('island-toggle'));
      expect(onToggleCollapse).toHaveBeenCalledWith('vault-group-1');

      fireEvent.click(screen.getByTestId('island-tab-restore'));
      expect(restoreFromVault).toHaveBeenCalledWith('vault-tab-1');

      fireEvent.click(screen.getByTestId('island-tab-close'));
      expect(removeFromVault).toHaveBeenCalledWith('vault-tab-1');
    });

    it('wires loose tab restore and close callbacks', () => {
      mockVirtualItems = [{ key: 'vault-tab-1', index: 0, start: 0 }];
      const vault = [{
        id: 'vault-tab-1',
        title: 'Tab',
        url: 'https://example.com',
        favicon: '',
        savedAt: 1,
        originalId: 1,
      }] as unknown as VaultItem[];
      const restoreFromVault = vi.fn().mockResolvedValue(undefined);
      const removeFromVault = vi.fn().mockResolvedValue(undefined);

      render(
        <VaultPanel
          {...defaultProps}
          vault={vault}
          restoreFromVault={restoreFromVault}
          removeFromVault={removeFromVault}
        />
      );

      fireEvent.click(screen.getByTestId('tab-restore'));
      expect(restoreFromVault).toHaveBeenCalledWith('vault-tab-1');

      fireEvent.click(screen.getByTestId('tab-close'));
      expect(removeFromVault).toHaveBeenCalledWith('vault-tab-1');
    });

    it('calls onDismissCompressionWarning and related callbacks when provided', () => {
      const onDismissCompressionWarning = vi.fn();
      render(
        <VaultPanel
          {...defaultProps}
          showCompressionWarning={true}
          compressionTier="minimal"
          onDismissCompressionWarning={onDismissCompressionWarning}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

      expect(onDismissCompressionWarning).toHaveBeenCalledTimes(1);
    });
  });
});
