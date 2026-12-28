import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Set up Chrome API mock BEFORE importing anything that might access chrome
const chromeMock = {
  storage: {
    sync: {
      get: vi.fn(async () => ({})),
      set: vi.fn(async () => {}),
    },
    local: {
      get: vi.fn(async () => ({})),
      set: vi.fn(async () => {}),
    },
  },
  runtime: {
    lastError: null,
  },
};

Object.defineProperty(globalThis, 'chrome', {
  value: chromeMock,
  writable: true,
  configurable: true,
});

import { vaultService } from '../../services/vaultService';
import { tabService } from '../../services/tabService';
import { quotaService } from '../../services/quotaService';
import { settingsService } from '../../services/settingsService';
import type { Tab, Island, AppearanceSettings, VaultItem } from '../../types/index';

// Use var to allow hoisting and access within vi.mock factory
var capturedWatcher: any;

vi.mock('../../services/vaultService', () => ({
  vaultService: {
    loadVault: vi.fn().mockResolvedValue({ vault: [], timestamp: 0 }),
    saveVault: vi.fn().mockResolvedValue({ success: true, bytesUsed: 0, bytesAvailable: 1000, warningLevel: 'none' }),
    migrateFromLegacy: vi.fn().mockResolvedValue({ migrated: false, itemCount: 0, from: 'none' }),
    toggleSyncMode: vi.fn().mockResolvedValue({ success: true }),
    disableVaultSync: vi.fn().mockResolvedValue({ success: true, bytesUsed: 0, bytesAvailable: 1000, warningLevel: 'none' }),
  }
}));

vi.mock('../../services/tabService', () => ({
  tabService: {
    getLiveTabsAndGroups: vi.fn().mockResolvedValue([]),
    moveIsland: vi.fn().mockResolvedValue(true),
    moveTab: vi.fn().mockResolvedValue(true),
    closeTabs: vi.fn().mockResolvedValue(true),
    closeTab: vi.fn().mockResolvedValue(true),
    updateTabGroup: vi.fn().mockResolvedValue(true),
    updateTabGroupCollapse: vi.fn().mockResolvedValue(true),
    consolidateAndGroupTabs: vi.fn().mockResolvedValue(true),
  }
}));

vi.mock('../../services/quotaService', () => ({
  quotaService: {
    getVaultQuota: vi.fn().mockResolvedValue({ used: 0, total: 100000, percentage: 0, available: 90000, warningLevel: 'none', orphanedChunks: 0 }),
    logQuotaDetails: vi.fn().mockResolvedValue({ used: 0, total: 100000, percentage: 0, available: 90000, warningLevel: 'none', orphanedChunks: 0 }),
  }
}));

vi.mock('../../services/settingsService', () => ({
  settingsService: {
    loadSettings: vi.fn().mockResolvedValue({
      appearanceSettings: {
        vaultSyncEnabled: true,
        sortGroupsByCount: false,
        sortVaultGroupsByCount: false,
      },
    }),
    loadLocalSettings: vi.fn().mockResolvedValue({
      showVault: true,
      dividerPosition: 50,
      settingsPanelWidth: 300
    }),
    watchSettings: vi.fn((cb) => {
      capturedWatcher = cb;
      return vi.fn();
    }),
    saveSettings: vi.fn(),
    saveLocalSettings: vi.fn(),
  }
}));

import { useStore } from '../useStore';

describe('Race Conditions & Concurrency', () => {
  let rafCallbacks: FrameRequestCallback[] = [];
  let rafId = 0;

  const triggerRAF = () => {
    const callbacks = [...rafCallbacks];
    rafCallbacks = [];
    callbacks.forEach(cb => cb(performance.now()));
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    rafCallbacks = [];
    rafId = 0;
    
    Object.defineProperty(globalThis, 'requestAnimationFrame', {
      value: (cb: FrameRequestCallback) => {
        rafCallbacks.push(cb);
        return ++rafId;
      },
      writable: true,
      configurable: true,
    });

    Object.defineProperty(globalThis, 'cancelAnimationFrame', {
      value: (id: number) => {
        rafCallbacks = rafCallbacks.filter((_, i) => i + 1 !== id);
      },
      writable: true,
      configurable: true,
    });
    
    useStore.setState({
      islands: [],
      vault: [],
      isUpdating: false,
      isRefreshing: false,
      pendingRefresh: false,
      lastVaultTimestamp: 0,
      appearanceSettings: {
        vaultSyncEnabled: true,
        sortGroupsByCount: false,
        sortVaultGroupsByCount: false,
      } as unknown as AppearanceSettings,
    });

    if (!capturedWatcher) {
      for(let i=0; i<10; i++) {
        await vi.advanceTimersByTimeAsync(10);
        if (capturedWatcher) break;
      }
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  describe('moveItemOptimistically', () => {
    it('only processes the latest move request within a single animation frame', async () => {
      const tabA: Tab = { id: 'live-tab-1', title: 'A' } as unknown as Tab;
      const tabB: Tab = { id: 'live-tab-2', title: 'B' } as unknown as Tab;
      const tabC: Tab = { id: 'live-tab-3', title: 'C' } as unknown as Tab;
      
      useStore.setState({ islands: [tabA, tabB, tabC] });

      const store = useStore.getState();
      
      store.moveItemOptimistically('live-tab-3', 'live-gap-0'); 
      store.moveItemOptimistically('live-tab-2', 'live-gap-0'); 

      triggerRAF();

      const { islands } = useStore.getState();
      expect(islands[0].id).toBe('live-tab-2');
      expect(islands[1].id).toBe('live-tab-1');
      expect(islands[2].id).toBe('live-tab-3');
    });
  });

  describe('syncLiveTabs', () => {
    it('prevents concurrent sync operations using isRefreshing lock', async () => {
      let resolveSync: (val: any) => void = () => {};
      const syncPromise = new Promise((resolve) => {
        resolveSync = resolve;
      }) as Promise<Island[]>;

      vi.mocked(tabService.getLiveTabsAndGroups).mockReturnValue(syncPromise);

      const store = useStore.getState();
      
      const firstSync = store.syncLiveTabs();
      expect(useStore.getState().isRefreshing).toBe(true);

      await store.syncLiveTabs();

      expect(tabService.getLiveTabsAndGroups).toHaveBeenCalledTimes(1);

      resolveSync([]);
      await firstSync;

      expect(useStore.getState().isRefreshing).toBe(false);
    });

    it('ignores sync requests if isUpdating lock is active', async () => {
      useStore.setState({ isUpdating: true });
      
      await useStore.getState().syncLiveTabs();
      
      expect(tabService.getLiveTabsAndGroups).not.toHaveBeenCalled();
      expect(useStore.getState().isRefreshing).toBe(false);
    });
  });

  describe('Storage Watcher & isUpdating lock', () => {
    it('ignores incoming storage changes while the store is locally updating', async () => {
      expect(capturedWatcher).toBeDefined();

      useStore.setState({ 
        isUpdating: true, 
        lastVaultTimestamp: 100,
        appearanceSettings: { vaultSyncEnabled: true } as unknown as AppearanceSettings
      });

      await capturedWatcher({
        vault_meta: {
          newValue: { timestamp: 200 }
        }
      }, 'sync');

      expect(vaultService.loadVault).not.toHaveBeenCalled();
    });

    it('reloads vault when incoming timestamp is newer and NOT updating', async () => {
      expect(capturedWatcher).toBeDefined();

      const reloadedVault: VaultItem[] = [{ id: 'vault-new', title: 'New', url: 'https://example.com', favicon: '', savedAt: 1, originalId: 1 }];
      vi.mocked(vaultService.loadVault).mockResolvedValue({ vault: reloadedVault, timestamp: 200 });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue({ used: 0, total: 100000, percentage: 0, available: 90000, warningLevel: 'none', orphanedChunks: 0 });

      useStore.setState({ 
        isUpdating: false, 
        lastVaultTimestamp: 100,
        appearanceSettings: { vaultSyncEnabled: true } as unknown as AppearanceSettings
      });

      await capturedWatcher({
        vault_meta: {
          newValue: { timestamp: 200 }
        }
      }, 'sync');

      expect(vaultService.loadVault).toHaveBeenCalled();
      expect(useStore.getState().vault).toEqual(reloadedVault);
      expect(useStore.getState().lastVaultTimestamp).toBe(200);
    });
  });

  describe('Concurrent Vault Operations', () => {
    it('processes vault operations sequentially to avoid race conditions', async () => {
      const { quotaService } = await import('../../services/quotaService');
      vi.spyOn(quotaService, 'getVaultQuota').mockResolvedValue({ used: 0, total: 100000, percentage: 0, available: 90000, warningLevel: 'none', orphanedChunks: 0 });
      
      const tab1: Tab = { id: 'live-tab-1', title: 'T1' } as unknown as Tab;
      const tab2: Tab = { id: 'live-tab-2', title: 'T2' } as unknown as Tab;
      
      useStore.setState({ islands: [tab1, tab2] });

      await useStore.getState().moveToVault('live-tab-1');
      await useStore.getState().moveToVault('live-tab-2');

      const { islands, vault } = useStore.getState();
      expect(islands).toHaveLength(0);
      expect(vault).toHaveLength(2);
      expect(vaultService.saveVault).toHaveBeenCalledTimes(2);
      
      expect(vault[0].id).not.toBe(vault[1].id);
      
      vi.spyOn(quotaService, 'getVaultQuota').mockRestore();
    });

    it('correctly updates lastVaultTimestamp after async save', async () => {
      vi.mocked(vaultService.saveVault).mockImplementation(async () => {
        return { success: true, bytesUsed: 10, bytesAvailable: 90, warningLevel: 'none' };
      });
      vi.mocked(quotaService.getVaultQuota).mockResolvedValue({ used: 10, total: 100000, percentage: 0.1, available: 90000, warningLevel: 'none', orphanedChunks: 0 });

      const store = useStore.getState();
      const initialTimestamp = store.lastVaultTimestamp;

      const savePromise = store.persistVault([], true);
      
      expect(store.lastVaultTimestamp).toBe(initialTimestamp);

      await savePromise;

      expect(useStore.getState().lastVaultTimestamp).toBeGreaterThan(initialTimestamp);
    });
  });

  describe('isUpdating semaphore blocking', () => {
    it('prevents sortGroupsToTop from running if already updating', async () => {
      useStore.setState({ isUpdating: true });
      
      await useStore.getState().sortGroupsToTop();
      
      expect(tabService.moveIsland).not.toHaveBeenCalled();
      expect(tabService.moveTab).not.toHaveBeenCalled();
    });
  });
});
