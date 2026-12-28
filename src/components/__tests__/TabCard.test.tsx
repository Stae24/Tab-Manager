import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import userEvent from '@testing-library/user-event';
import { useSortable } from '@dnd-kit/sortable';
import type { AppearanceSettings, LiveItem, VaultItem, VaultTab } from '../../types';
import { TabCard } from '../TabCard';
import { tabService } from '../../services/tabService';
import { getBorderRadiusClass } from '../../utils/cn';
import { ACTIVE_INDICATOR_HEIGHT_DEFAULT, ACTIVE_INDICATOR_WIDTH_DEFAULT, Z_INDEX_SCALE } from '../../constants';

const { mockStore, defaultAppearance } = vi.hoisted(() => {
  const defaultAppearance = {
    tabDensity: 'normal' as AppearanceSettings['tabDensity'],
    borderRadius: 'medium' as AppearanceSettings['borderRadius'],
    buttonSize: 'medium' as AppearanceSettings['buttonSize'],
    showFavicons: true,
    showFrozenIndicators: true,
    restoreFrozenState: true,
    showAudioIndicators: 'both' as AppearanceSettings['showAudioIndicators'],
    vaultIndicatorStyle: 'off' as AppearanceSettings['vaultIndicatorStyle'],
    vaultIndicatorColor: '#00d4ff',
    vaultIndicatorBorderWidth: 2,
    showActiveIndicator: true,
    faviconSource: 'chrome' as AppearanceSettings['faviconSource'],
    faviconFallback: 'google' as AppearanceSettings['faviconFallback'],
    faviconSize: '16' as AppearanceSettings['faviconSize'],
    tabElementOrder: 'favicon-indicators-title' as AppearanceSettings['tabElementOrder'],
    dragOpacity: 0.5,
    customButtonHoverSize: false,
    buttonHoverPaddingPx: 4,
    unsaveSavedTabs: true,
    confirmCloseOtherTabs: true,
    skipPinnedTabsOnBulkActions: true,
    skipActiveTabOnFreeze: true,
    tabPaddingTop: undefined as number | undefined,
    tabPaddingBottom: undefined as number | undefined,
    tabPaddingLeft: undefined as number | undefined,
    tabPaddingRight: undefined as number | undefined,
    tabActionButtonGap: undefined as number | undefined,
    tabFaviconDisplaySize: undefined as number | undefined,
    activeIndicatorWidth: undefined as number | undefined,
    activeIndicatorHeight: undefined as number | undefined,
    tabIndicatorIconSize: undefined as number | undefined,
    tabBorderWidth: undefined as number | undefined,
    tabGap: undefined as number | undefined,
  };
  return {
    defaultAppearance,
    mockStore: {
      appearanceSettings: { ...defaultAppearance },
      islands: [] as LiveItem[],
      vault: [] as VaultItem[],
      removeFromVault: vi.fn(),
      unsaveVaultTabsByUrl: vi.fn(),
      parsedQuery: undefined as unknown,
      searchResults: [] as unknown[],
    },
  };
});

vi.mock('@dnd-kit/sortable', () => ({
  useSortable: vi.fn(),
}));

vi.mock('@dnd-kit/utilities', () => ({
  CSS: {
    Translate: {
      toString: vi.fn((transform: { x: number; y: number } | null) =>
        transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : ''
      ),
    },
  },
}));

vi.mock('../../store/useStore', () => {
  const useStore = vi.fn((selector?: (state: typeof mockStore) => unknown) => selector ? selector(mockStore) : mockStore);
  (useStore as unknown as { getState: () => typeof mockStore }).getState = () => mockStore;
  return {
    useStore,
    parseNumericId: vi.fn((id: string) => {
      const match = id.match(/live-tab-(\d+)/);
      return match ? parseInt(match[1], 10) : null;
    }),
  };
});

vi.mock('../../services/tabService', () => ({
  tabService: {
    closeTab: vi.fn(),
    closeTabs: vi.fn(),
    discardTab: vi.fn(),
    discardTabs: vi.fn(),
    ungroupTab: vi.fn(),
    pinTab: vi.fn(),
    unpinTab: vi.fn(),
    muteTab: vi.fn(),
    unmuteTab: vi.fn(),
    duplicateTab: vi.fn(),
    copyTabUrl: vi.fn(),
  },
}));

vi.mock('../../contexts/ScrollContainerContext', () => ({
  useScrollContainer: vi.fn(() => ({ containerRef: { current: null } })),
}));

vi.mock('../Favicon', () => ({
  Favicon: ({ src }: { src?: string }) => <img src={src} alt="favicon" data-testid="favicon" />,
}));

class MockIntersectionObserver {
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}
vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);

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

describe('TabCard', () => {
  const defaultTab = {
    id: 'live-tab-1',
    title: 'Test Tab',
    url: 'https://example.com',
    favicon: 'https://example.com/favicon.ico',
    active: false,
    discarded: false,
    windowId: 1,
    index: 0,
    groupId: -1,
    muted: false,
    pinned: false,
    audible: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.appearanceSettings = { ...defaultAppearance };
    mockStore.islands = [];
    mockStore.vault = [];
    mockStore.parsedQuery = undefined;
    mockStore.searchResults = [];
    vi.mocked(useSortable).mockReturnValue(makeSortable());
  });

  describe('Rendering', () => {
    it('renders tab title', () => {
      render(<TabCard tab={defaultTab} />);

      expect(screen.getByText('Test Tab')).toBeInTheDocument();
    });

    it('renders with empty title', () => {
      const { container } = render(<TabCard tab={{ ...defaultTab, title: '' }} />);
      expect(container.querySelector('.cursor-grab')).toBeInTheDocument();
    });

    it('applies correct density class', () => {
      mockStore.appearanceSettings.tabDensity = 'compact';
      const { container } = render(<TabCard tab={defaultTab} />);

      expect(container.firstChild?.firstChild).toHaveClass('py-1');
    });

    it('applies correct border radius class', () => {
      mockStore.appearanceSettings.borderRadius = 'large';
      const { container } = render(<TabCard tab={defaultTab} />);

      expect(container.querySelector('.cursor-grab')).toHaveClass(getBorderRadiusClass('large'));
    });
  });

  describe('State Indicators', () => {
    it('shows discarded indicator when tab.discarded', () => {
      const { container } = render(<TabCard tab={{ ...defaultTab, discarded: true }} />);
      expect(container.querySelector('svg.text-blue-400')).toBeInTheDocument();
    });

    it('hides discarded indicator when showFrozenIndicators=false', () => {
      mockStore.appearanceSettings.showFrozenIndicators = false;
      const { container } = render(<TabCard tab={{ ...defaultTab, discarded: true }} />);

      expect(container.querySelector('svg.text-blue-400')).not.toBeInTheDocument();
    });

    it('shows audio indicator when tab.audible', () => {
      const { container } = render(<TabCard tab={{ ...defaultTab, audible: true }} />);
      expect(container.querySelector('svg.text-green-400')).toBeInTheDocument();
    });

    it('shows muted indicator when tab.muted', () => {
      const { container } = render(<TabCard tab={{ ...defaultTab, muted: true }} />);
      expect(container.querySelector('svg.text-orange-400')).toBeInTheDocument();
    });

    it('hides audio indicators when showAudioIndicators=off', () => {
      mockStore.appearanceSettings.showAudioIndicators = 'off';
      const { container } = render(<TabCard tab={{ ...defaultTab, audible: true, muted: true }} />);

      expect(container.querySelector('svg.text-green-400')).not.toBeInTheDocument();
      expect(container.querySelector('svg.text-orange-400')).not.toBeInTheDocument();
    });

    it('shows active indicator when tab.active', () => {
      const { container } = render(<TabCard tab={{ ...defaultTab, active: true }} />);
      const indicator = container.querySelector('.rounded-r-full') as HTMLElement;

      expect(indicator).toBeInTheDocument();
      expect(indicator.style.width).toBe(`${ACTIVE_INDICATOR_WIDTH_DEFAULT}px`);
      expect(indicator.style.height).toBe(`${ACTIVE_INDICATOR_HEIGHT_DEFAULT}px`);
    });

    it('hides active indicator when showActiveIndicator=false', () => {
      mockStore.appearanceSettings.showActiveIndicator = false;
      const { container } = render(<TabCard tab={{ ...defaultTab, active: true }} />);

      expect(container.querySelector('.rounded-r-full')).not.toBeInTheDocument();
    });

    it('shows loading spinner when isLoading=true', () => {
      const { container } = render(<TabCard tab={defaultTab} isLoading={true} />);
      expect(container.querySelector('svg.animate-spin')).toBeInTheDocument();
      expect(container.querySelector('.animate-pulse-glow')).toBeInTheDocument();
    });
  });

  describe('Vault Connection Indicators', () => {
    const vaultTab = (url: string, id = 'vault-tab-1-1'): VaultTab => ({
      id,
      title: 'Saved Tab',
      url,
      favicon: '',
      savedAt: 1,
      originalId: 1,
    });

    it('shows the icon marker when a live tab URL is saved in the vault', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'icon';
      mockStore.vault = [vaultTab('HTTPS://EXAMPLE.com/#section')];

      render(<TabCard tab={defaultTab} />);

      const marker = screen.getByTestId('vault-connection-icon');
      expect(marker).toHaveAttribute('data-status', 'in-vault');
      expect(screen.getByTitle('Saved in vault')).toBe(marker);
    });

    it('finds matching URLs inside vault groups', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'icon';
      mockStore.vault = [{
        id: 'vault-group-1-1',
        title: 'Saved Group',
        color: 'blue',
        collapsed: false,
        savedAt: 1,
        originalId: 1,
        tabs: [{ ...vaultTab('https://example.com/'), id: 'vault-tab-2-1', originalId: 2 }],
      }];

      render(<TabCard tab={defaultTab} />);

      expect(screen.getByTestId('vault-connection-icon')).toBeInTheDocument();
    });

    it('does not match a different query string', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'icon';
      mockStore.vault = [vaultTab('https://example.com/?page=2')];

      render(<TabCard tab={{ ...defaultTab, url: 'https://example.com/?page=1' }} />);

      expect(screen.queryByTestId('vault-connection-icon')).not.toBeInTheDocument();
    });

    it('shows a dot marker with the configured color', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'dot';
      mockStore.appearanceSettings.vaultIndicatorColor = '#ff5500';
      mockStore.vault = [vaultTab(defaultTab.url)];

      render(<TabCard tab={defaultTab} />);

      const marker = screen.getByTestId('vault-connection-dot');
      expect(marker).toBeInTheDocument();
      const dot = marker.firstElementChild as HTMLElement;
      expect(dot).toHaveStyle({ backgroundColor: '#ff5500' });
    });

    it('shows a border marker with configured color and thickness', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'border';
      mockStore.appearanceSettings.vaultIndicatorColor = '#123456';
      mockStore.appearanceSettings.vaultIndicatorBorderWidth = 3;
      mockStore.vault = [vaultTab(defaultTab.url)];

      render(<TabCard tab={defaultTab} />);

      const border = screen.getByTestId('vault-connection-border');
      expect(border.style.borderWidth).toBe('3px');
      expect(border.style.borderColor).toBe('rgb(18, 52, 86)');
      expect(screen.queryByTestId('vault-connection-icon')).not.toBeInTheDocument();
    });

    it('shows no indicator when the style is off', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'off';
      mockStore.vault = [vaultTab(defaultTab.url)];

      render(<TabCard tab={defaultTab} />);

      expect(screen.queryByTestId('vault-connection-icon')).not.toBeInTheDocument();
      expect(screen.queryByTestId('vault-connection-dot')).not.toBeInTheDocument();
      expect(screen.queryByTestId('vault-connection-border')).not.toBeInTheDocument();
    });

    it('marks vault cards when a matching live tab is open', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'icon';
      mockStore.islands = [defaultTab];

      render(<TabCard tab={defaultTab} isVault={true} />);

      const marker = screen.getByTestId('vault-connection-icon');
      expect(marker).toHaveAttribute('data-status', 'open-live');
      expect(screen.getByTitle('Open in a tab')).toBe(marker);
    });

    it('does not mark a vault card just because its own URL is in the vault', () => {
      mockStore.appearanceSettings.vaultIndicatorStyle = 'icon';
      mockStore.vault = [vaultTab(defaultTab.url)];

      render(<TabCard tab={defaultTab} isVault={true} />);

      expect(screen.queryByTestId('vault-connection-icon')).not.toBeInTheDocument();
    });
  });

  describe('Favicon', () => {
    it('renders favicon with correct source', () => {
      render(<TabCard tab={defaultTab} isOverlay={true} />);
      expect(screen.getByTestId('favicon')).toHaveAttribute('src', defaultTab.favicon);
    });

    it('defers favicon loading until the card enters the viewport', () => {
      render(<TabCard tab={defaultTab} />);
      expect(screen.queryByTestId('favicon')).not.toBeInTheDocument();
    });

    it('loads favicon once IntersectionObserver reports it visible', async () => {
      let visibleCallback: IntersectionObserverCallback | undefined;
      class CapturingIntersectionObserver {
        constructor(cb: IntersectionObserverCallback) {
          if (!visibleCallback) visibleCallback = cb;
        }
        observe = vi.fn();
        disconnect = vi.fn();
        unobserve = vi.fn();
      }
      vi.stubGlobal('IntersectionObserver', CapturingIntersectionObserver);

      render(<TabCard tab={defaultTab} />);
      expect(screen.queryByTestId('favicon')).not.toBeInTheDocument();

      visibleCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);

      await vi.waitFor(() => {
        expect(screen.getByTestId('favicon')).toBeInTheDocument();
      });
    });

    it('immediately loads favicon when isOverlay=true', () => {
      render(<TabCard tab={defaultTab} isOverlay={true} />);

      expect(screen.getByTestId('favicon')).toBeInTheDocument();
    });

    it('hides favicon when showFavicons=false', () => {
      mockStore.appearanceSettings.showFavicons = false;
      render(<TabCard tab={defaultTab} isOverlay={true} />);

      expect(screen.queryByTestId('favicon')).not.toBeInTheDocument();
    });
  });

  describe('Click Handlers', () => {
    it('calls onClick when clicked', async () => {
      const onClick = vi.fn();
      const { container } = render(<TabCard tab={defaultTab} onClick={onClick} />);
      const tabElement = container.querySelector('.cursor-grab');

      expect(tabElement).toBeInTheDocument();
      await userEvent.click(tabElement as Element);

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('does not call onClick when isDragging', async () => {
      vi.mocked(useSortable).mockReturnValue(makeSortable({ isDragging: true }));

      const onClick = vi.fn();
      render(<TabCard tab={defaultTab} onClick={onClick} />);

      await userEvent.click(screen.getByText('Test Tab'));

      expect(onClick).not.toHaveBeenCalled();
    });

    it('does not call onClick when isOverlay', async () => {
      const onClick = vi.fn();
      render(<TabCard tab={defaultTab} onClick={onClick} isOverlay={true} />);

      await userEvent.click(screen.getByText('Test Tab'));

      expect(onClick).not.toHaveBeenCalled();
    });
  });

  describe('Action Buttons', () => {
    it('calls onClose when close button clicked', async () => {
      const onClose = vi.fn();
      render(<TabCard tab={defaultTab} onClose={onClose} />);

      const closeButton = screen.getByTitle('Close Tab');
      await userEvent.click(closeButton);

      expect(onClose).toHaveBeenCalled();
    });

    it('calls onSave when save button clicked (non-vault)', async () => {
      const onSave = vi.fn();
      render(<TabCard tab={defaultTab} onSave={onSave} />);

      const saveButton = screen.getByTitle('Save to Vault');
      await userEvent.click(saveButton);

      expect(onSave).toHaveBeenCalled();
    });

    it('calls onRestore when restore button clicked (vault)', async () => {
      const onRestore = vi.fn();
      render(<TabCard tab={defaultTab} onRestore={onRestore} isVault={true} />);

      const restoreButton = screen.getByTitle('Open in Window');
      await userEvent.click(restoreButton);

      expect(onRestore).toHaveBeenCalled();
    });

    it('hides save button when isVault=true', () => {
      render(<TabCard tab={defaultTab} onSave={vi.fn()} isVault={true} />);

      expect(screen.queryByTitle('Save to Vault')).not.toBeInTheDocument();
    });

    it('hides restore button when isVault=false', () => {
      render(<TabCard tab={defaultTab} onRestore={vi.fn()} />);

      expect(screen.queryByTitle('Open in Window')).not.toBeInTheDocument();
    });
  });

  describe('Styling', () => {
    it('applies overlay styles when isOverlay=true', () => {
      const { container } = render(<TabCard tab={defaultTab} isOverlay={true} />);

      expect(container.firstChild).toHaveClass('relative');
    });

    it('renders vault card with delete action', () => {
      const { container } = render(<TabCard tab={defaultTab} isVault={true} />);

      expect(container.querySelector('.cursor-grab')).toBeInTheDocument();
      expect(screen.getByTitle('Delete from Vault')).toBeInTheDocument();
    });

    it('applies loading styles when isLoading=true', () => {
      const { container } = render(<TabCard tab={defaultTab} isLoading={true} />);
      const row = container.firstChild?.firstChild;

      expect(row).toHaveClass('cursor-not-allowed', 'animate-pulse-glow');
    });

    it('applies drag opacity from settings', () => {
      vi.mocked(useSortable).mockReturnValue(makeSortable({ isDragging: true }));
      mockStore.appearanceSettings.dragOpacity = 0.7;
      const { container } = render(<TabCard tab={defaultTab} />);

      expect((container.firstChild as HTMLElement).style.opacity).toBe('0.7');
    });

    it('keeps full opacity on drag overlay', () => {
      vi.mocked(useSortable).mockReturnValue(makeSortable({ isDragging: true }));
      mockStore.appearanceSettings.dragOpacity = 0.7;
      const { container } = render(<TabCard tab={defaultTab} isOverlay={true} />);

      expect((container.firstChild as HTMLElement).style.opacity).toBe('1');
    });

    it('applies custom tab padding and border width', () => {
      mockStore.appearanceSettings.tabPaddingTop = 3;
      mockStore.appearanceSettings.tabPaddingBottom = 5;
      mockStore.appearanceSettings.tabPaddingLeft = 7;
      mockStore.appearanceSettings.tabPaddingRight = 9;
      mockStore.appearanceSettings.tabBorderWidth = 4;

      const { container } = render(<TabCard tab={defaultTab} />);
      const row = container.firstChild?.firstChild as HTMLElement;

      expect(row.style.paddingTop).toBe('3px');
      expect(row.style.paddingBottom).toBe('5px');
      expect(row.style.paddingLeft).toBe('7px');
      expect(row.style.paddingRight).toBe('9px');
      expect(row.style.borderWidth).toBe('4px');
    });

    it('does not apply tabGap as inner flex gap on the card row', () => {
      mockStore.appearanceSettings.tabGap = 20;

      const { container } = render(<TabCard tab={defaultTab} />);
      const row = container.firstChild?.firstChild as HTMLElement;

      expect(row.style.gap).toBe('');
    });

    it('applies custom tab action button gap', () => {
      mockStore.appearanceSettings.tabActionButtonGap = 10;

      render(<TabCard tab={defaultTab} onClose={vi.fn()} />);
      const actions = screen.getByTitle('Close Tab').parentElement as HTMLElement;

      expect(actions.style.gap).toBe('10px');
    });

    it('applies custom favicon display size', async () => {
      mockStore.appearanceSettings.showFavicons = true;
      mockStore.appearanceSettings.tabFaviconDisplaySize = 24;

      render(<TabCard tab={defaultTab} isOverlay={true} />);
      const favicon = await screen.findByTestId('favicon');
      const wrapper = favicon.parentElement as HTMLElement;

      expect(wrapper.style.width).toBe('24px');
      expect(wrapper.style.height).toBe('24px');
    });

    it('applies custom active indicator size', () => {
      mockStore.appearanceSettings.activeIndicatorWidth = 4;
      mockStore.appearanceSettings.activeIndicatorHeight = 20;

      const { container } = render(<TabCard tab={{ ...defaultTab, active: true }} />);
      const indicator = Array.from(container.querySelectorAll('div')).find(
        (el) => el.style.width === '4px' && el.style.height === '20px'
      );

      expect(indicator).toBeTruthy();
    });

  });

  describe('Context Menu', () => {
    it('shows context menu on right-click', async () => {
      render(<TabCard tab={defaultTab} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      expect(screen.getByText('FREEZE')).toBeInTheDocument();
    });

    it('hides context menu when isOverlay=true', async () => {
      render(<TabCard tab={defaultTab} isOverlay={true} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      expect(screen.queryByText('FREEZE')).not.toBeInTheDocument();
    });

    it('contains freeze action', async () => {
      render(<TabCard tab={defaultTab} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      expect(screen.getByText('FREEZE')).toBeInTheDocument();
    });

    it('contains ungroup action', async () => {
      render(<TabCard tab={{ ...defaultTab, groupId: 1 }} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      expect(screen.getByText('UNGROUP')).toBeInTheDocument();
    });

    it('contains pin/unpin action', async () => {
      render(<TabCard tab={defaultTab} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      expect(screen.getByText('PIN')).toBeInTheDocument();
    });

    it('contains mute/unmute action', async () => {
      render(<TabCard tab={defaultTab} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      expect(screen.getByText('MUTE')).toBeInTheDocument();
    });

    it('contains duplicate action', async () => {
      render(<TabCard tab={defaultTab} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      expect(screen.getByText('DUPLICATE')).toBeInTheDocument();
    });

    it('contains copy URL action', async () => {
      render(<TabCard tab={defaultTab} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      expect(screen.getByText('COPY URL')).toBeInTheDocument();
    });

    it('calls tabService.discardTab on freeze', async () => {
      render(<TabCard tab={defaultTab} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      const freezeButton = screen.getByText('FREEZE');
      await userEvent.click(freezeButton);

      expect(tabService.discardTab).toHaveBeenCalledWith(1);
    });

    it('calls tabService.ungroupTab on ungroup', async () => {
      render(<TabCard tab={{ ...defaultTab, groupId: 1 }} />);

      const card = screen.getByText('Test Tab');
      fireEvent.contextMenu(card);

      const ungroupButton = screen.getByText('UNGROUP');
      await userEvent.click(ungroupButton);

      expect(tabService.ungroupTab).toHaveBeenCalledWith(1);
    });
  });

  describe('DnD Integration', () => {
    it('provides correct sortable id', () => {
      render(<TabCard tab={defaultTab} />);

      expect(useSortable).toHaveBeenCalledWith(expect.objectContaining({
        id: defaultTab.id,
        data: { type: 'tab', tab: defaultTab },
      }));
    });

    it('disables sortable when disabled=true', () => {
      render(<TabCard tab={defaultTab} disabled={true} />);

      expect(useSortable).toHaveBeenCalledWith(expect.objectContaining({ disabled: true }));
    });

    it('applies transform styles during drag', () => {
      vi.mocked(useSortable).mockReturnValue(makeSortable({
        transform: { x: 10, y: 20, scaleX: 1, scaleY: 1 },
        transition: 'transform 200ms',
        isDragging: true,
      }));

      const { container } = render(<TabCard tab={defaultTab} />);
      const wrapper = container.firstChild as HTMLElement;

      expect(wrapper.style.transform).toBe('translate3d(10px, 20px, 0)');
      expect(wrapper.style.transition).toBe('transform 200ms');
    });

    it('raises overlay above other tabs', () => {
      const { container } = render(<TabCard tab={defaultTab} isOverlay={true} />);

      expect((container.firstChild as HTMLElement).style.zIndex).toBe(String(Z_INDEX_SCALE.dragOverlay));
    });
  });
});
