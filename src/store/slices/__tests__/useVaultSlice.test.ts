import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Tab, Island, VaultItem, VaultTab, AppearanceSettings, VaultQuotaInfo, VaultStorageResult } from '../../../types/index';
import type { TransferItem } from '../../../utils/transferFormat';

vi.mock('../../../services/vaultService', () => ({
  vaultService: {
    loadVault: vi.fn(),
    saveVault: vi.fn(),
    toggleSyncMode: vi.fn(),
    disableVaultSync: vi.fn(),
    estimateBytesInUse: vi.fn().mockReturnValue(100),
    withVaultWriteLock: vi.fn((task: () => Promise<unknown>) => task()),
  }
}));

vi.mock('../../../services/quotaService', () => ({
  quotaService: {
    getVaultQuota: vi.fn(),
  }
}));

vi.mock('../../../services/tabService', () => ({
  tabService: {
    closeTabs: vi.fn(),
    closeTab: vi.fn(),
    createTab: vi.fn(),
    createIsland: vi.fn(),
    discardTabWhenReady: vi.fn().mockResolvedValue(true),
    pinTab: vi.fn().mockResolvedValue(undefined),
    muteTab: vi.fn().mockResolvedValue(undefined),
    getCurrentWindowTabs: vi.fn(),
    getCurrentWindowGroups: vi.fn(),
    getLiveTabsAndGroups: vi.fn(),
  }
}));

vi.mock('../../../services/settingsService', () => ({
  settingsService: {
    saveSettings: vi.fn(),
    loadSettings: vi.fn().mockResolvedValue({ appearanceSettings: null }),
  }
}));

vi.mock('../../../utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }
}));

import { StateCreator } from 'zustand';
import { create } from 'zustand';
import { vaultService } from '../../../services/vaultService';
import { quotaService } from '../../../services/quotaService';
import { tabService } from '../../../services/tabService';
import { createTabSlice, TabSlice } from '../useTabSlice';
import { createVaultSlice, VaultSlice } from '../useVaultSlice';
import { createUISlice, UISlice } from '../useUISlice';
import { createAppearanceSlice, AppearanceSlice } from '../useAppearanceSlice';
import { createCommandSlice, CommandSlice } from '../useCommandSlice';
import { defaultAppearanceSettings } from '../../utils';

type TestStore = TabSlice & VaultSlice & UISlice & AppearanceSlice & CommandSlice;

const createTestStore = (initialState: Partial<TestStore> = {}) => {
  const slice: StateCreator<TestStore, [], [], TestStore> = (set, get, api) => ({
    ...createTabSlice(set, get, api),
    ...createVaultSlice(set, get, api),
    ...createUISlice(set, get, api),
    ...createAppearanceSlice(set, get, api),
    ...createCommandSlice(set, get, api),
    ...initialState,
  });
  return create<TestStore>()(slice);
};

const createMockTab = (overrides: Partial<Tab> = {}): Tab => ({
  id: 'live-tab-1',
  title: 'Test Tab',
  url: 'https://example.com',
  favicon: 'https://example.com/favicon.ico',
  active: false,
  discarded: false,
  windowId: 1,
  index: 0,
  groupId: -1,
  ...overrides,
});

const createMockIsland = (overrides: Partial<Island> = {}): Island => ({
  id: 'live-group-1',
  title: 'Test Group',
  color: 'blue',
  collapsed: false,
  tabs: [createMockTab({ id: 'live-tab-2', groupId: 1 })],
  ...overrides,
});

const createMockVaultTab = (overrides: Partial<VaultTab> = {}): VaultTab => ({
  id: 'vault-tab-1',
  title: 'Test Tab',
  url: 'https://example.com',
  favicon: 'https://example.com/favicon.ico',
  savedAt: Date.now(),
  originalId: 1,
  ...overrides,
});

const createMockVaultItem = (overrides: Partial<VaultItem> = {}): VaultItem => createMockVaultTab(overrides as Partial<VaultTab>);

const createMockQuota = (overrides: Partial<VaultQuotaInfo> = {}): VaultQuotaInfo => ({
  used: 1000,
  available: 50000,
  total: 102400,
  percentage: 0.01,
  warningLevel: 'none',
  ...overrides,
});

describe('useVaultSlice', () => {
  let store: ReturnType<typeof createTestStore>;

  beforeEach(() => {
    vi.clearAllMocks();
    store = createTestStore();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('persistVault', () => {
    it('calls vaultService.saveVault', async () => {
      const vault: VaultItem[] = [createMockVaultItem()];
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().persistVault(vault, true);

      expect(vaultService.saveVault).toHaveBeenCalledWith(vault, { syncEnabled: true });
    });

    it('reverts on failure', async () => {
      const vault: VaultItem[] = [createMockVaultItem()];
      const previousVault: VaultItem[] = [];
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: false, error: 'SYNC_FAILED' });

      await store.getState().persistVault(vault, true, previousVault);

      expect(store.getState().vault).toEqual(previousVault);
    });

    it('sets compression tier', async () => {
      const vault: VaultItem[] = [createMockVaultItem()];
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({
        success: true,
        compressionTier: 'minimal'
      });

      await store.getState().persistVault(vault, true);

      expect(store.getState().compressionTier).toBe('minimal');
    });

    it('shows compression warning when tier is not full', async () => {
      const vault: VaultItem[] = [createMockVaultItem()];
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ 
        success: true, 
        compressionTier: 'minimal' 
      });

      await store.getState().persistVault(vault, true);

      expect(store.getState().showCompressionWarning).toBe(true);
    });

    it('handles fallbackToLocal', async () => {
      const vault: VaultItem[] = [createMockVaultItem()];
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ 
        success: true, 
        fallbackToLocal: true 
      });
      vi.mocked(vaultService.disableVaultSync).mockResolvedValue({ success: true });

      await store.getState().persistVault(vault, true);

      expect(store.getState().effectiveSyncEnabled).toBe(false);
    });

    it('updates quota after save', async () => {
      const vault: VaultItem[] = [createMockVaultItem()];
      const mockQuota = createMockQuota();
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(mockQuota);
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().persistVault(vault, true);

      expect(store.getState().vaultQuota).toEqual(mockQuota);
    });

    it('sets quotaExceededPending on QUOTA_EXCEEDED error', async () => {
      const vault: VaultItem[] = [createMockVaultItem()];
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ 
        success: false, 
        error: 'QUOTA_EXCEEDED' 
      });

      await store.getState().persistVault(vault, true);

      expect(store.getState().quotaExceededPending).not.toBeNull();
    });
  });

  describe('refreshVaultQuota', () => {
    it('fetches and sets quota', async () => {
      const mockQuota = createMockQuota();
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(mockQuota);

      await store.getState().refreshVaultQuota();

      expect(store.getState().vaultQuota).toEqual(mockQuota);
    });
  });

  describe('setVaultSyncEnabled', () => {
    it('enables sync successfully', async () => {
      vi.mocked(vaultService.toggleSyncMode).mockResolvedValue({ success: true });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());

      const result = await store.getState().setVaultSyncEnabled(true);

      expect(result.success).toBe(true);
      expect(store.getState().effectiveSyncEnabled).toBe(true);
    });

    it('disables sync successfully', async () => {
      vi.mocked(vaultService.toggleSyncMode).mockResolvedValue({ success: true });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());

      const result = await store.getState().setVaultSyncEnabled(false);

      expect(result.success).toBe(true);
      expect(store.getState().effectiveSyncEnabled).toBe(false);
    });

    it('handles fallbackToLocal', async () => {
      vi.mocked(vaultService.toggleSyncMode).mockResolvedValue({ 
        success: true, 
        fallbackToLocal: true 
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());

      const result = await store.getState().setVaultSyncEnabled(true);

      expect(result.fallbackToLocal).toBe(true);
    });

    it('saves settings after toggle', async () => {
      vi.mocked(vaultService.toggleSyncMode).mockResolvedValue({ success: true });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());

      await store.getState().setVaultSyncEnabled(true);

      expect(store.getState().appearanceSettings.vaultSyncEnabled).toBe(true);
    });

    it('refreshes quota after toggle', async () => {
      const mockQuota = createMockQuota();
      vi.mocked(vaultService.toggleSyncMode).mockResolvedValue({ success: true });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(mockQuota);

      await store.getState().setVaultSyncEnabled(true);

      expect(store.getState().vaultQuota).toEqual(mockQuota);
    });
  });

  describe('moveToVault', () => {
    it('returns early when item not found', async () => {
      store = createTestStore({ islands: [] });

      await store.getState().moveToVault('live-tab-999');

      expect(store.getState().vault).toHaveLength(0);
    });

    it('quota check blocks move when not allowed', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ islands: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota({ available: 0, percentage: 1.0 }));

      await store.getState().moveToVault('live-tab-1');

      expect(store.getState().vault).toHaveLength(0);
    });

    it('removes item from islands', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ islands: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-1');

      expect(store.getState().islands).toHaveLength(0);
    });

    it('removes from nested group', async () => {
      const groupTab = createMockTab({ id: 'live-tab-99', groupId: 1 });
      const island = createMockIsland({ id: 'live-group-1', tabs: [groupTab] });
      store = createTestStore({ islands: [island] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-99');

      const updatedIsland = store.getState().islands[0] as Island;
      expect(updatedIsland.tabs).toHaveLength(0);
    });

    it('generates vault ID with timestamp', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ islands: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-1');

      const vaultItem = store.getState().vault[0];
      expect(String(vaultItem.id)).toMatch(/^vault-/);
    });

    it('preserves originalId', async () => {
      const tab = createMockTab({ id: 'live-tab-123' });
      store = createTestStore({ islands: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-123');

      const vaultItem = store.getState().vault[0];
      expect(vaultItem.originalId).toBe(123);
    });

    it('adds to vault array', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ islands: [tab], vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-1');

      expect(store.getState().vault).toHaveLength(1);
    });

    it('persists vault after move', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ islands: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-1');

      expect(vaultService.saveVault).toHaveBeenCalled();
    });

    it('closes tabs on success for island', async () => {
      const island = createMockIsland({ id: 'live-group-1', tabs: [createMockTab({ id: 'live-tab-1' }), createMockTab({ id: 'live-tab-2' })] });
      store = createTestStore({ islands: [island] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTabs).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-group-1');

      expect(tabService.closeTabs).toHaveBeenCalled();
    });

    it('closes single tab on success', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ islands: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-1');

      expect(tabService.closeTab).toHaveBeenCalledWith(1);
    });

    it('reverts islands on persist failure', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ islands: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: false, error: 'SYNC_FAILED' });

      await store.getState().moveToVault('live-tab-1');

      expect(store.getState().islands).toHaveLength(1);
    });
  });

  describe('saveToVault', () => {
    it('quota check blocks save when not allowed', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota({ available: 0, percentage: 1.0 }));

      await store.getState().saveToVault(tab);

      expect(store.getState().vault).toHaveLength(0);
    });

    it('transforms item ID', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().saveToVault(tab);

      expect(String(store.getState().vault[0].id)).toMatch(/^vault-/);
    });

    it('preserves originalId', async () => {
      const tab = createMockTab({ id: 'live-tab-123' });
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().saveToVault(tab);

      expect(store.getState().vault[0].originalId).toBe(123);
    });

    it('adds savedAt timestamp', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().saveToVault(tab);

      expect(store.getState().vault[0].savedAt).toBeDefined();
    });

    it('persists new vault', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().saveToVault(tab);

      expect(vaultService.saveVault).toHaveBeenCalled();
    });
  });

  describe('restoreFromVault', () => {
    it('returns early when item not found', async () => {
      store = createTestStore({ vault: [] });

      await store.getState().restoreFromVault('vault-tab-999');

      expect(tabService.createTab).not.toHaveBeenCalled();
    });

    it('restores island (multiple tabs)', async () => {
      const vaultIsland: VaultItem = {
        id: 'vault-group-1',
        title: 'Test Group',
        color: 'blue',
        collapsed: false,
        tabs: [createMockVaultTab({ url: 'https://example.com' })],
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [vaultIsland] });
      vi.mocked(tabService.getCurrentWindowTabs).mockResolvedValue([]);
      vi.mocked(tabService.getCurrentWindowGroups).mockResolvedValue([]);
      vi.mocked(tabService.createTab).mockResolvedValue({ id: 1 } as chrome.tabs.Tab);
      vi.mocked(tabService.createIsland).mockResolvedValue(1);

      await store.getState().restoreFromVault('vault-group-1');

      expect(tabService.createTab).toHaveBeenCalled();
    });

    it('restores single tab', async () => {
      const vaultTab: VaultItem = {
        ...createMockTab({ id: 'vault-tab-1', url: 'https://example.com' }),
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [vaultTab] });
      vi.mocked(tabService.getCurrentWindowTabs).mockResolvedValue([]);
      vi.mocked(tabService.getCurrentWindowGroups).mockResolvedValue([]);
      vi.mocked(tabService.createTab).mockResolvedValue({ id: 1 } as chrome.tabs.Tab);

      await store.getState().restoreFromVault('vault-tab-1');

      expect(tabService.createTab).toHaveBeenCalled();
    });

    it('discards restored frozen tabs only after the group is created', async () => {
      const order: string[] = [];
      const vaultIsland: VaultItem = {
        id: 'vault-group-1',
        title: 'Frozen Group',
        color: 'blue',
        collapsed: false,
        tabs: [createMockVaultTab({ url: 'https://example.com', wasFrozen: true })],
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({
        vault: [vaultIsland],
        appearanceSettings: { ...defaultAppearanceSettings, restoreFrozenState: true },
      });
      vi.mocked(tabService.getCurrentWindowTabs).mockResolvedValue([]);
      vi.mocked(tabService.getCurrentWindowGroups).mockResolvedValue([]);
      vi.mocked(tabService.createTab).mockResolvedValue({ id: 1 } as chrome.tabs.Tab);
      let resolveCreateIsland!: (value: number) => void;
      const createIslandPromise = new Promise<number>((resolve) => {
        resolveCreateIsland = resolve;
      });
      vi.mocked(tabService.createIsland).mockImplementation(async () => {
        order.push('createIsland');
        return createIslandPromise;
      });
      vi.mocked(tabService.discardTabWhenReady).mockImplementation(async () => {
        order.push('discardTabWhenReady');
        return true;
      });

      const restorePromise = store.getState().restoreFromVault('vault-group-1');
      await vi.waitFor(() => expect(tabService.createIsland).toHaveBeenCalled());

      expect(tabService.discardTabWhenReady).not.toHaveBeenCalled();
      resolveCreateIsland(1);
      await restorePromise;

      expect(tabService.discardTabWhenReady).toHaveBeenCalledWith(1);
      expect(order).toEqual(['createIsland', 'discardTabWhenReady']);
    });

    it('calculates insertion index with groups', async () => {
      const vaultTab: VaultItem = {
        ...createMockTab({ id: 'vault-tab-1', url: 'https://example.com' }),
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [vaultTab] });
      vi.mocked(tabService.getCurrentWindowTabs).mockResolvedValue([
        { id: 1, index: 0, groupId: 1 } as chrome.tabs.Tab,
      ]);
      vi.mocked(tabService.getCurrentWindowGroups).mockResolvedValue([
        { id: 1 } as chrome.tabGroups.TabGroup,
      ]);
      vi.mocked(tabService.createTab).mockResolvedValue({ id: 2 } as chrome.tabs.Tab);

      await store.getState().restoreFromVault('vault-tab-1');

      expect(tabService.createTab).toHaveBeenCalledWith(expect.objectContaining({ index: expect.any(Number) }));
    });

    it('preserves group color/title when restoring island', async () => {
      const vaultIsland: VaultItem = {
        id: 'vault-group-1',
        title: 'My Group',
        color: 'red',
        collapsed: false,
        tabs: [createMockVaultTab({ url: 'https://example.com' })],
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [vaultIsland] });
      vi.mocked(tabService.getCurrentWindowTabs).mockResolvedValue([]);
      vi.mocked(tabService.getCurrentWindowGroups).mockResolvedValue([]);
      vi.mocked(tabService.createTab).mockResolvedValue({ id: 1 } as chrome.tabs.Tab);
      vi.mocked(tabService.createIsland).mockResolvedValue(1);

      await store.getState().restoreFromVault('vault-group-1');

      expect(tabService.createIsland).toHaveBeenCalledWith(
        expect.any(Array),
        'My Group',
        'red'
      );
    });
  });

  describe('createVaultGroup', () => {
    it('creates empty group', async () => {
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().createVaultGroup();

      const vaultItem = store.getState().vault[0];
      expect('tabs' in vaultItem && vaultItem.tabs).toEqual([]);
    });

    it('generates unique ID', async () => {
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().createVaultGroup();

      const vaultItem = store.getState().vault[0];
      expect(String(vaultItem.id)).toMatch(/^vault-group-new-/);
    });

    it('sets default properties', async () => {
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().createVaultGroup();

      const vaultItem = store.getState().vault[0];
      expect('title' in vaultItem ? vaultItem.title : '').toBe('');
      expect('color' in vaultItem ? vaultItem.color : '').toBe('grey');
    });

    it('persists vault', async () => {
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().createVaultGroup();

      expect(vaultService.saveVault).toHaveBeenCalled();
    });
  });

  describe('reorderVault', () => {
    it('sets vault state', async () => {
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const newVault: VaultItem[] = [createMockVaultItem({ id: 'vault-tab-1' })];
      await store.getState().reorderVault(newVault);

      expect(store.getState().vault).toEqual(newVault);
    });

    it('persists new order', async () => {
      store = createTestStore({ vault: [] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const newVault: VaultItem[] = [createMockVaultItem({ id: 'vault-tab-1' })];
      await store.getState().reorderVault(newVault);

      expect(vaultService.saveVault).toHaveBeenCalled();
    });
  });

  describe('toggleVaultGroupCollapse', () => {
    it('ignores non-vault IDs', async () => {
      const vaultIsland: VaultItem = {
        id: 'live-group-1',
        title: 'Test Group',
        color: 'blue',
        collapsed: false,
        tabs: [],
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [vaultIsland] });

      await store.getState().toggleVaultGroupCollapse('live-group-1');

      const vaultItem = store.getState().vault[0];
      expect('collapsed' in vaultItem ? vaultItem.collapsed : 'not-an-island').toBe(false);
    });

    it('toggles collapsed state', async () => {
      const vaultIsland: VaultItem = {
        id: 'vault-group-1',
        title: 'Test Group',
        color: 'blue',
        collapsed: false,
        tabs: [],
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [vaultIsland] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().toggleVaultGroupCollapse('vault-group-1');

      const vaultItem = store.getState().vault[0];
      expect('collapsed' in vaultItem && vaultItem.collapsed).toBe(true);
    });

    it('persists when not updating', async () => {
      const vaultIsland: VaultItem = {
        id: 'vault-group-1',
        title: 'Test Group',
        color: 'blue',
        collapsed: false,
        tabs: [],
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [vaultIsland], isUpdating: false });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().toggleVaultGroupCollapse('vault-group-1');

      expect(vaultService.saveVault).toHaveBeenCalled();
    });

    it('skips persist when updating', async () => {
      const vaultIsland: VaultItem = {
        id: 'vault-group-1',
        title: 'Test Group',
        color: 'blue',
        collapsed: false,
        tabs: [],
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [vaultIsland], isUpdating: true });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().toggleVaultGroupCollapse('vault-group-1');

      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });
  });

  describe('sortVaultGroupsToTop', () => {
    it('categorizes items', async () => {
      const pinnedTab: VaultItem = { ...createMockVaultItem({ id: 'vault-tab-1', wasPinned: true }), savedAt: Date.now(), originalId: 1 };
      const looseTab: VaultItem = { ...createMockVaultItem({ id: 'vault-tab-2' }), savedAt: Date.now(), originalId: 2 };
      const group: VaultItem = { id: 'vault-group-3', title: 'Test Group', color: 'blue', collapsed: false, tabs: [], savedAt: Date.now(), originalId: 3 };
      store = createTestStore({ vault: [looseTab, group, pinnedTab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().sortVaultGroupsToTop();

      expect(vaultService.saveVault).toHaveBeenCalled();
    });

    it('sorts groups by count when enabled', async () => {
      const smallGroup: VaultItem = { 
        id: 'vault-group-1', 
        title: 'Small Group',
        color: 'blue',
        collapsed: false,
        tabs: [createMockVaultTab()], 
        savedAt: Date.now(), 
        originalId: 1 
      };
      const largeGroup: VaultItem = { 
        id: 'vault-group-2',
        title: 'Large Group',
        color: 'blue',
        collapsed: false,
        tabs: [createMockVaultTab(), createMockVaultTab()], 
        savedAt: Date.now(), 
        originalId: 2 
      };
      store = createTestStore({ 
        vault: [smallGroup, largeGroup],
        appearanceSettings: { ...defaultAppearanceSettings, sortVaultGroupsByCount: true },
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().sortVaultGroupsToTop();

      expect(vaultService.saveVault).toHaveBeenCalled();
    });

    it('skips if already sorted', async () => {
      const tab: VaultItem = { ...createMockVaultItem(), savedAt: Date.now(), originalId: 1 };
      store = createTestStore({ vault: [tab] });

      await store.getState().sortVaultGroupsToTop();

      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('calls reorderVault when needs sorting', async () => {
      const pinnedTab: VaultItem = { ...createMockVaultItem({ id: 'vault-tab-1', wasPinned: true }) };
      const looseTab: VaultItem = { ...createMockVaultItem({ id: 'vault-tab-2', wasPinned: false }) };
      store = createTestStore({ vault: [looseTab, pinnedTab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().sortVaultGroupsToTop();

      expect(vaultService.saveVault).toHaveBeenCalled();
    });
  });

  describe('deleteVaultDuplicates', () => {
    it('finds duplicates in groups', async () => {
      const group1: VaultItem = {
        id: 'vault-group-1',
        title: 'Group 1',
        color: 'blue',
        collapsed: false,
        tabs: [createMockVaultTab({ id: 't1', url: 'https://example.com' })],
        savedAt: Date.now(),
        originalId: 1
      };
      const group2: VaultItem = {
        id: 'vault-group-2',
        title: 'Group 2',
        color: 'blue',
        collapsed: false,
        tabs: [createMockVaultTab({ id: 't2', url: 'https://example.com' })],
        savedAt: Date.now(),
        originalId: 2
      };
      store = createTestStore({ vault: [group1, group2] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().deleteVaultDuplicates();

      expect(store.getState().vault).toHaveLength(2);
      expect((store.getState().vault[0] as { tabs: unknown[] }).tabs).toHaveLength(1);
      expect((store.getState().vault[1] as { tabs: unknown[] }).tabs).toHaveLength(0);
    });

    it('finds duplicates in loose items', async () => {
      const tab1: VaultItem = { ...createMockTab({ id: 'vault-tab-1', url: 'https://example.com' }), savedAt: Date.now(), originalId: 1 };
      const tab2: VaultItem = { ...createMockTab({ id: 'vault-tab-2', url: 'https://example.com' }), savedAt: Date.now(), originalId: 2 };
      store = createTestStore({ vault: [tab1, tab2] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().deleteVaultDuplicates();

      expect(store.getState().vault).toHaveLength(1);
    });

    it('normalizes URLs', async () => {
      const tab1: VaultItem = { ...createMockTab({ id: 'vault-tab-1', url: 'https://Example.com/' }), savedAt: Date.now(), originalId: 1 };
      const tab2: VaultItem = { ...createMockTab({ id: 'vault-tab-2', url: 'https://example.com' }), savedAt: Date.now(), originalId: 2 };
      store = createTestStore({ vault: [tab1, tab2] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().deleteVaultDuplicates();

      expect(store.getState().vault).toHaveLength(1);
    });

    it('keeps first occurrence', async () => {
      const tab1: VaultItem = { ...createMockTab({ id: 'vault-tab-1', url: 'https://example.com' }), savedAt: Date.now(), originalId: 1 };
      const tab2: VaultItem = { ...createMockTab({ id: 'vault-tab-2', url: 'https://example.com' }), savedAt: Date.now(), originalId: 2 };
      store = createTestStore({ vault: [tab1, tab2] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().deleteVaultDuplicates();

      expect(String(store.getState().vault[0].id)).toBe('vault-tab-1');
    });

    it('handles no duplicates', async () => {
      const tab1: VaultItem = { ...createMockTab({ url: 'https://example.com' }), savedAt: Date.now(), originalId: 1 };
      const tab2: VaultItem = { ...createMockTab({ url: 'https://other.com' }), savedAt: Date.now(), originalId: 2 };
      store = createTestStore({ vault: [tab1, tab2] });

      await store.getState().deleteVaultDuplicates();

      expect(store.getState().vault).toHaveLength(2);
    });

    it('persists cleaned vault', async () => {
      const tab1: VaultItem = { ...createMockTab({ id: 'vault-tab-1', url: 'https://example.com' }), savedAt: Date.now(), originalId: 1 };
      const tab2: VaultItem = { ...createMockTab({ id: 'vault-tab-2', url: 'https://example.com' }), savedAt: Date.now(), originalId: 2 };
      store = createTestStore({ vault: [tab1, tab2] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().deleteVaultDuplicates();

      expect(vaultService.saveVault).toHaveBeenCalled();
    });
  });

  describe('removeFromVault', () => {
    it('removes item by ID', async () => {
      const tab: VaultItem = { ...createMockTab({ id: 'vault-tab-1' }), savedAt: Date.now(), originalId: 1 };
      store = createTestStore({ vault: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().removeFromVault('vault-tab-1');

      expect(store.getState().vault).toHaveLength(0);
    });

    it('persists after removal', async () => {
      const tab: VaultItem = { ...createMockTab({ id: 'vault-tab-1' }), savedAt: Date.now(), originalId: 1 };
      store = createTestStore({ vault: [tab] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().removeFromVault('vault-tab-1');

      expect(vaultService.saveVault).toHaveBeenCalled();
    });
  });

  describe('unsaveVaultTabsByUrl', () => {
    it('applies the removal to the latest vault loaded inside the write lock', async () => {
      const stale = createMockVaultItem({ id: 'vault-stale', url: 'https://stale.com' });
      const latest = [
        createMockVaultTab({ id: 'vault-remove', url: 'https://example.com/page' }),
        createMockVaultTab({ id: 'vault-keep', url: 'https://other.com/page' }),
      ];
      store = createTestStore({ vault: [stale] });
      vi.mocked(vaultService.loadVault).mockResolvedValue({ vault: latest, timestamp: 0 });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().unsaveVaultTabsByUrl('https://www.example.com/page?utm_source=x');

      expect(vaultService.withVaultWriteLock).toHaveBeenCalled();
      expect(store.getState().vault.map((item) => item.id)).toEqual(['vault-keep']);
      expect(vaultService.saveVault).toHaveBeenCalledWith(
        [latest[1]],
        { syncEnabled: true },
        true
      );
    });

    it('restores the previous vault when persistence rejects', async () => {
      const original = createMockVaultTab({ id: 'vault-original', url: 'https://example.com/page' });
      store = createTestStore({ vault: [original] });
      vi.mocked(vaultService.loadVault).mockResolvedValue({ vault: [original], timestamp: 0 });
      vi.mocked(vaultService.saveVault).mockRejectedValue(new Error('write failed'));

      await expect(store.getState().unsaveVaultTabsByUrl('https://example.com/page')).rejects.toThrow('write failed');

      expect(store.getState().vault).toEqual([original]);
    });
  });

  describe('checkQuotaBeforeSave (via moveToVault)', () => {
    it('allows move when sync disabled', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      store = createTestStore({ 
        islands: [tab],
        effectiveSyncEnabled: false,
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-1');

      expect(store.getState().vault).toHaveLength(1);
    });

    it('auto-switches to local on quota exceeded', async () => {
      const tab = createMockTab({ id: 'live-tab-1' });
      const existingVaultItem: VaultItem = { ...createMockTab({ id: 'vault-existing' }), savedAt: Date.now(), originalId: 99 };
      store = createTestStore({
        islands: [tab],
        vault: [existingVaultItem],
        effectiveSyncEnabled: true,
        appearanceSettings: { ...defaultAppearanceSettings, vaultSyncEnabled: true },
      });
      // Set total to a very small value so the vault won't fit
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota({ total: 100, available: 0, percentage: 1.0 }));
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });
      vi.mocked(tabService.closeTab).mockResolvedValue(undefined);

      await store.getState().moveToVault('live-tab-1');

      expect(store.getState().effectiveSyncEnabled).toBe(false);
    });
  });

  describe('frozen vault state', () => {
    it('does not store frozen state when keep frozen state is off', async () => {
      const tab = createMockTab({ discarded: true });
      store = createTestStore({
        appearanceSettings: { ...defaultAppearanceSettings, restoreFrozenState: false },
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().saveToVault(tab);

      const saved = store.getState().vault[0] as VaultTab;
      expect(saved.wasFrozen).toBeUndefined();
    });

    it('stores frozen state when keep frozen state is on', async () => {
      const tab = createMockTab({ discarded: true });
      store = createTestStore({
        appearanceSettings: { ...defaultAppearanceSettings, restoreFrozenState: true },
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().saveToVault(tab);

      const saved = store.getState().vault[0] as VaultTab;
      expect(saved.wasFrozen).toBe(true);
    });

    it('does not import the frozen state into the vault when keep frozen state is off', async () => {
      store = createTestStore({
        appearanceSettings: { ...defaultAppearanceSettings, restoreFrozenState: false },
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().importToVault([
        { title: 'Imported', url: 'https://imported.example.com', discarded: true },
      ]);

      const imported = store.getState().vault[0] as VaultTab;
      expect(imported.wasFrozen).toBeUndefined();
    });

    it('ignores the vault frozen toggle when keep frozen state is off', async () => {
      const tab = createMockVaultTab({ id: 'vault-tab-1' });
      store = createTestStore({
        vault: [tab],
        appearanceSettings: { ...defaultAppearanceSettings, restoreFrozenState: false },
      });

      await store.getState().toggleVaultTabHint('vault-tab-1', 'wasFrozen');

      expect((store.getState().vault[0] as VaultTab).wasFrozen).toBeUndefined();
      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('removes frozen state from loose tabs and group tabs and persists', async () => {
      const looseTab = createMockVaultTab({ id: 'vault-tab-1', wasFrozen: true });
      const group: VaultItem = {
        id: 'vault-group-1',
        title: 'Group',
        color: 'blue',
        collapsed: false,
        tabs: [createMockVaultTab({ id: 'vault-tab-2', wasFrozen: true })],
        savedAt: Date.now(),
        originalId: 1,
      };
      store = createTestStore({ vault: [looseTab, group] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().clearVaultFrozenState();

      const [savedLoose, savedGroup] = store.getState().vault;
      expect('wasFrozen' in (savedLoose as VaultTab)).toBe(false);
      expect('tabs' in savedGroup && 'wasFrozen' in savedGroup.tabs[0]).toBe(false);
      expect(vaultService.saveVault).toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('handles fallbackToLocal from saveVault in persistVault', async () => {
      const vault: VaultItem[] = [createMockVaultItem()];
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true, fallbackToLocal: true });
      vi.mocked(vaultService.disableVaultSync).mockResolvedValue({ success: true });

      await store.getState().persistVault(vault, true);

      expect(store.getState().effectiveSyncEnabled).toBe(false);
    });

    it('handles loadSettings fallback in setVaultSyncEnabled', async () => {
      vi.mocked(vaultService.toggleSyncMode).mockResolvedValue({ success: false });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());

      const result = await store.getState().setVaultSyncEnabled(true);

      expect(result.success).toBe(false);
    });
  });

  describe('importToVault', () => {
    const importItems: TransferItem[] = [
      { title: 'Loose Tab', url: 'https://new.test' },
      {
        title: 'Imported Group',
        color: 'blue',
        collapsed: true,
        tabs: [
          { title: 'A', url: 'https://a.test', pinned: true },
          { title: 'B', url: 'https://b.test', discarded: true },
        ],
      },
    ];

    it('imports loose tabs and groups into the vault', async () => {
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const result = await store.getState().importToVault(importItems, { skipExisting: false });

      expect(result).toEqual({ success: true, addedGroups: 1, addedTabs: 3, skippedDuplicates: 0 });
      const vault = store.getState().vault;
      expect(vault).toHaveLength(2);
      expect(vault[0]).toMatchObject({ title: 'Loose Tab', url: 'https://new.test' });
      const group = vault[1] as Extract<VaultItem, { tabs: unknown[] }>;
      expect(group).toMatchObject({ title: 'Imported Group', color: 'blue', collapsed: true });
      expect(group.tabs.map((tab) => tab.url)).toEqual(['https://a.test', 'https://b.test']);
      expect(vaultService.saveVault).toHaveBeenCalled();
    });

    it('skips existing URLs including duplicates within the import', async () => {
      const existing = createMockVaultTab({ id: 'vault-existing', url: 'https://example.com/page' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const result = await store.getState().importToVault([
        { title: 'Duplicate', url: 'https://www.example.com/page?utm_source=x' },
        {
          title: 'Group',
          color: 'red',
          tabs: [
            { title: 'Dup', url: 'https://example.com/page' },
            { title: 'Fresh', url: 'https://fresh.test' },
          ],
        },
      ], { skipExisting: true });

      expect(result).toEqual({ success: true, addedGroups: 1, addedTabs: 1, skippedDuplicates: 2 });
      const importedGroup = store.getState().vault[1] as Extract<VaultItem, { tabs: VaultTab[] }>;
      expect(importedGroup.tabs).toHaveLength(1);
      expect(importedGroup.tabs[0].url).toBe('https://fresh.test');
    });

    it('returns success without persisting when every tab is skipped', async () => {
      const existing = createMockVaultTab({ url: 'https://example.com/page' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());

      const result = await store.getState().importToVault([
        { title: 'Duplicate', url: 'https://example.com/page' },
        {
          title: 'All duplicate group',
          color: 'blue',
          tabs: [{ title: 'Dup', url: 'https://example.com/page' }],
        },
      ], { skipExisting: true });

      expect(result).toEqual({ success: true, addedGroups: 0, addedTabs: 0, skippedDuplicates: 2 });
      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('returns QUOTA_EXCEEDED when quota is exhausted and sync is off', async () => {
      store = createTestStore({
        effectiveSyncEnabled: true,
        appearanceSettings: { ...defaultAppearanceSettings, vaultSyncEnabled: false },
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota({ total: 100, available: 0, percentage: 1 }));

      const result = await store.getState().importToVault(importItems);

      expect(result).toMatchObject({ success: false, error: 'QUOTA_EXCEEDED', addedTabs: 0 });
      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('auto-switches to local storage when quota is exhausted with sync on', async () => {
      vi.mocked(quotaService.getVaultQuota)
        .mockResolvedValueOnce(createMockQuota({ total: 100, available: 0, percentage: 1 }))
        .mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.disableVaultSync).mockResolvedValue({ success: true });
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const result = await store.getState().importToVault(importItems);

      expect(result.success).toBe(true);
      expect(store.getState().effectiveSyncEnabled).toBe(false);
      expect(store.getState().appearanceSettings.vaultSyncEnabled).toBe(false);
      expect(vaultService.disableVaultSync).toHaveBeenCalled();
    });

    it('returns an error when disabling sync fails after quota exhaustion', async () => {
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota({ total: 100, available: 0, percentage: 1 }));
      vi.mocked(vaultService.disableVaultSync).mockResolvedValue({ success: false, error: 'SYNC_FAILED' });

      const result = await store.getState().importToVault(importItems);

      expect(result).toMatchObject({ success: false, error: 'SYNC_FAILED' });
      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('rolls back and returns error when persistence fails', async () => {
      const existing = createMockVaultItem({ id: 'vault-existing' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: false, error: 'SYNC_FAILED' });

      const result = await store.getState().importToVault(importItems);

      expect(result).toMatchObject({ success: false, error: 'SYNC_FAILED', addedTabs: 0 });
      expect(store.getState().vault).toEqual([existing]);
    });
  });

  describe('replaceVault', () => {
    const replaceItems: TransferItem[] = [
      { title: 'Loose Tab', url: 'https://new.test' },
      {
        title: 'Imported Group',
        color: 'blue',
        collapsed: true,
        tabs: [
          { title: 'A', url: 'https://a.test', pinned: true },
          { title: 'B', url: 'https://b.test', discarded: true },
        ],
      },
    ];

    it('replaces existing vault items and persists the new vault', async () => {
      const existing = createMockVaultItem({ id: 'vault-old', url: 'https://old.test' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const result = await store.getState().replaceVault(replaceItems);

      expect(result).toEqual({ success: true, replacedGroups: 1, replacedTabs: 3 });
      const vault = store.getState().vault;
      expect(vault).toHaveLength(2);
      expect(vault.some((item) => item.id === 'vault-old')).toBe(false);
      expect(vault[0]).toMatchObject({ title: 'Loose Tab', url: 'https://new.test' });
      const group = vault[1] as Extract<VaultItem, { tabs: unknown[] }>;
      expect(group).toMatchObject({ title: 'Imported Group', color: 'blue', collapsed: true });
      expect(group.tabs.map((tab) => tab.url)).toEqual(['https://a.test', 'https://b.test']);
      expect(vaultService.saveVault).toHaveBeenCalledWith(
        vault,
        expect.objectContaining({ syncEnabled: true })
      );
    });

    it('keeps imported tabs even when their URLs exist in the old vault', async () => {
      const existing = createMockVaultTab({ id: 'vault-old', url: 'https://new.test' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const result = await store.getState().replaceVault(replaceItems);

      expect(result).toEqual({ success: true, replacedGroups: 1, replacedTabs: 3 });
      expect(store.getState().vault.some((item) => item.id === 'vault-old')).toBe(false);
      expect(store.getState().vault[0]).toMatchObject({ title: 'Loose Tab', url: 'https://new.test' });
    });

    it('refuses to replace the vault with an empty import', async () => {
      const existing = createMockVaultItem({ id: 'vault-old' });
      store = createTestStore({ vault: [existing] });

      const result = await store.getState().replaceVault([]);

      expect(result).toEqual({ success: false, replacedGroups: 0, replacedTabs: 0, error: 'EMPTY_IMPORT' });
      expect(store.getState().vault).toEqual([existing]);
      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('returns QUOTA_EXCEEDED and keeps the old vault when sync is off', async () => {
      const existing = createMockVaultItem({ id: 'vault-old' });
      store = createTestStore({
        vault: [existing],
        effectiveSyncEnabled: true,
        appearanceSettings: { ...defaultAppearanceSettings, vaultSyncEnabled: false },
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota({ total: 100, available: 0, percentage: 1 }));

      const result = await store.getState().replaceVault(replaceItems);

      expect(result).toEqual({ success: false, replacedGroups: 0, replacedTabs: 0, error: 'QUOTA_EXCEEDED' });
      expect(store.getState().vault).toEqual([existing]);
      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('switches to local storage and replaces the vault when quota is exceeded with sync on', async () => {
      const existing = createMockVaultItem({ id: 'vault-old' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota)
        .mockResolvedValueOnce(createMockQuota({ total: 100, available: 0, percentage: 1 }))
        .mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.disableVaultSync).mockResolvedValue({ success: true });
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const result = await store.getState().replaceVault(replaceItems);

      expect(result).toEqual({ success: true, replacedGroups: 1, replacedTabs: 3 });
      expect(store.getState().effectiveSyncEnabled).toBe(false);
      expect(store.getState().appearanceSettings.vaultSyncEnabled).toBe(false);
      expect(vaultService.disableVaultSync).toHaveBeenCalled();
      expect(store.getState().vault.some((item) => item.id === 'vault-old')).toBe(false);
    });

    it('keeps the old vault when disabling sync fails after quota exhaustion', async () => {
      const existing = createMockVaultItem({ id: 'vault-old' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota({ total: 100, available: 0, percentage: 1 }));
      vi.mocked(vaultService.disableVaultSync).mockResolvedValue({ success: false, error: 'SYNC_FAILED' });

      const result = await store.getState().replaceVault(replaceItems);

      expect(result).toEqual({ success: false, replacedGroups: 0, replacedTabs: 0, error: 'SYNC_FAILED' });
      expect(store.getState().vault).toEqual([existing]);
      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('rolls back to the old vault when persistence fails', async () => {
      const existing = createMockVaultItem({ id: 'vault-old' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: false, error: 'SYNC_FAILED' });

      const result = await store.getState().replaceVault(replaceItems);

      expect(result).toEqual({ success: false, replacedGroups: 0, replacedTabs: 0, error: 'SYNC_FAILED' });
      expect(store.getState().vault).toEqual([existing]);
    });

    it('rolls back to the old vault when saving throws', async () => {
      const existing = createMockVaultItem({ id: 'vault-old' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockRejectedValue(new Error('storage failed'));

      const result = await store.getState().replaceVault(replaceItems);

      expect(result).toEqual({ success: false, replacedGroups: 0, replacedTabs: 0, error: 'SYNC_FAILED' });
      expect(store.getState().vault).toEqual([existing]);
    });

    it('keeps pinned and muted hints but skips frozen hints by default', async () => {
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().replaceVault([
        { title: 'Hints', url: 'https://hints.test', pinned: true, muted: true, discarded: true },
      ]);

      const tab = store.getState().vault[0] as VaultTab;
      expect(tab.wasPinned).toBe(true);
      expect(tab.wasMuted).toBe(true);
      expect(tab.wasFrozen).toBeUndefined();
    });

    it('keeps frozen hints when restoreFrozenState is on', async () => {
      store = createTestStore({
        appearanceSettings: { ...defaultAppearanceSettings, restoreFrozenState: true },
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().replaceVault([
        { title: 'Frozen', url: 'https://frozen.test', discarded: true },
      ]);

      expect((store.getState().vault[0] as VaultTab).wasFrozen).toBe(true);
    });

    it('replaces the vault with a group that has no tabs', async () => {
      const existing = createMockVaultItem({ id: 'vault-old' });
      store = createTestStore({ vault: [existing] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      const result = await store.getState().replaceVault([
        { title: 'Empty Group', color: 'red', tabs: [] },
      ]);

      expect(result).toEqual({ success: true, replacedGroups: 1, replacedTabs: 0 });
      const vault = store.getState().vault;
      expect(vault).toHaveLength(1);
      expect(vault[0]).toMatchObject({ title: 'Empty Group', color: 'red', tabs: [] });
    });
  });

  describe('deleteEmptyVaultGroups', () => {
    it('removes empty groups and keeps non-empty groups and loose tabs', async () => {
      const emptyGroup = { id: 'vault-group-empty-1', title: 'Empty', color: 'blue', collapsed: false, tabs: [], savedAt: 1, originalId: 1 };
      const fullGroup = { id: 'vault-group-full-1', title: 'Full', color: 'green', collapsed: false, tabs: [createMockVaultTab({ id: 'vault-tab-in-group' })], savedAt: 1, originalId: 2 };
      const loose = createMockVaultTab({ id: 'vault-loose' });
      store = createTestStore({ vault: [emptyGroup, fullGroup, loose] as VaultItem[] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().deleteEmptyVaultGroups();

      expect(store.getState().vault.map((item) => item.id)).toEqual(['vault-group-full-1', 'vault-loose']);
      expect(vaultService.saveVault).toHaveBeenCalledTimes(1);
    });

    it('does nothing when there are no empty groups', async () => {
      const loose = createMockVaultTab({ id: 'vault-loose' });
      store = createTestStore({ vault: [loose] });

      await store.getState().deleteEmptyVaultGroups();

      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });
  });

  describe('removeFromVault nested tabs', () => {
    it('removes a tab from inside a vault group', async () => {
      const tabA = createMockVaultTab({ id: 'vault-tab-a' });
      const tabB = createMockVaultTab({ id: 'vault-tab-b' });
      const group = { id: 'vault-group-1', title: 'Group', color: 'blue', collapsed: false, tabs: [tabA, tabB], savedAt: 1, originalId: 1 };
      store = createTestStore({ vault: [group] as VaultItem[] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().removeFromVault('vault-tab-a');

      const updated = store.getState().vault[0] as Extract<VaultItem, { tabs: VaultTab[] }>;
      expect(updated.tabs.map((tab) => tab.id)).toEqual(['vault-tab-b']);
    });
  });

  describe('unsaveVaultTabsByUrl edge cases', () => {
    it('ignores invalid URLs and vaults without matches', async () => {
      store = createTestStore({ vault: [createMockVaultTab({ id: 'vault-keep', url: 'https://keep.test' })] });
      vi.mocked(vaultService.loadVault).mockResolvedValue({
        vault: [createMockVaultTab({ id: 'vault-keep', url: 'https://keep.test' })],
        timestamp: 0,
      });

      await store.getState().unsaveVaultTabsByUrl('');
      await store.getState().unsaveVaultTabsByUrl('https://missing.test');

      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('removes matching tabs from groups', async () => {
      const matching = createMockVaultTab({ id: 'vault-tab-match', url: 'https://example.com/page' });
      const keep = createMockVaultTab({ id: 'vault-tab-keep', url: 'https://other.test' });
      const group = { id: 'vault-group-1', title: 'Group', color: 'blue', collapsed: false, tabs: [matching, keep], savedAt: 1, originalId: 1 };
      store = createTestStore({ vault: [group] as VaultItem[] });
      vi.mocked(vaultService.loadVault).mockResolvedValue({ vault: [group] as VaultItem[], timestamp: 0 });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().unsaveVaultTabsByUrl('https://www.example.com/page?utm_medium=test');

      const updated = store.getState().vault[0] as Extract<VaultItem, { tabs: VaultTab[] }>;
      expect(updated.tabs.map((tab) => tab.id)).toEqual(['vault-tab-keep']);
    });
  });

  describe('toggleVaultTabHint and clearVaultFrozenState', () => {
    it('toggles hints on loose and nested vault tabs', async () => {
      const loose = createMockVaultTab({ id: 'vault-loose' });
      const nested = createMockVaultTab({ id: 'vault-nested' });
      const group = { id: 'vault-group-1', title: 'Group', color: 'blue', collapsed: false, tabs: [nested], savedAt: 1, originalId: 1 };
      store = createTestStore({ vault: [loose, group] as VaultItem[] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().toggleVaultTabHint('vault-loose', 'wasPinned');
      await store.getState().toggleVaultTabHint('vault-nested', 'wasMuted');

      expect((store.getState().vault[0] as VaultTab).wasPinned).toBe(true);
      const updatedGroup = store.getState().vault[1] as Extract<VaultItem, { tabs: VaultTab[] }>;
      expect(updatedGroup.tabs[0].wasMuted).toBe(true);
    });

    it('skips frozen hint changes when restoreFrozenState is off', async () => {
      store = createTestStore({
        vault: [createMockVaultTab({ id: 'vault-loose' })],
        appearanceSettings: { ...defaultAppearanceSettings, restoreFrozenState: false },
      });

      await store.getState().toggleVaultTabHint('vault-loose', 'wasFrozen');

      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });

    it('clears wasFrozen hints from both loose and grouped tabs', async () => {
      const loose = createMockVaultTab({ id: 'vault-loose', wasFrozen: true, wasPinned: true });
      const nested = createMockVaultTab({ id: 'vault-nested', wasFrozen: true });
      const group = { id: 'vault-group-1', title: 'Group', color: 'blue', collapsed: false, tabs: [nested], savedAt: 1, originalId: 1 };
      const untouchedGroup = { id: 'vault-group-2', title: 'Plain', color: 'red', collapsed: false, tabs: [createMockVaultTab({ id: 'vault-plain' })], savedAt: 1, originalId: 2 };
      store = createTestStore({ vault: [loose, group, untouchedGroup] as VaultItem[] });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue(createMockQuota());
      vi.mocked(vaultService.saveVault).mockResolvedValue({ success: true });

      await store.getState().clearVaultFrozenState();

      const updatedLoose = store.getState().vault[0] as VaultTab;
      const updatedGroup = store.getState().vault[1] as Extract<VaultItem, { tabs: VaultTab[] }>;
      expect(updatedLoose.wasFrozen).toBeUndefined();
      expect(updatedLoose.wasPinned).toBe(true);
      expect(updatedGroup.tabs[0].wasFrozen).toBeUndefined();
      expect(vaultService.saveVault).toHaveBeenCalledTimes(1);
    });

    it('does nothing when no tab has frozen state', async () => {
      store = createTestStore({ vault: [createMockVaultTab({ id: 'vault-loose' })] });

      await store.getState().clearVaultFrozenState();

      expect(vaultService.saveVault).not.toHaveBeenCalled();
    });
  });
});
