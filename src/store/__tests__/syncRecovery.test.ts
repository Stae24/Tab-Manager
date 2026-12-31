import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import type { VaultItem } from '../../types/index';
import { asMock } from '../../test-utils/asMock';

vi.stubGlobal('chrome', {
  storage: {
    sync: {
      get: vi.fn(),
      set: vi.fn(),
      remove: vi.fn(),
      getBytesInUse: vi.fn(),
    },
    local: {
      get: vi.fn().mockResolvedValue({ vault_local: [] }),
      set: vi.fn(),
      remove: vi.fn(),
    },
    onChanged: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  runtime: {
    lastError: null,
  },
});

const createMockVaultItem = (id: number, title: string): VaultItem => ({
  id: `vault-tab-${id}`,
  title,
  url: `https://example${id}.com`,
  favicon: '',
  savedAt: Date.now(),
  originalId: id,
} as VaultItem);

describe('loadVaultWithRetry', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.useFakeTimers();
    asMock(chrome.storage.local.get).mockResolvedValue({ vault_local: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns immediately on successful load', async () => {
    const mockVault = [createMockVaultItem(1, 'Test Tab')];
    
    asMock(chrome.storage.sync.get).mockResolvedValue({});
    asMock(chrome.storage.local.get).mockResolvedValue({ vault_local: mockVault });

    const { vaultService } = await import('../../services/vaultService');
    const result = await vaultService.loadVault({ syncEnabled: false });

    expect(result.fallbackToLocal).toBeFalsy();
  });

  it('retries on transient fallback', async () => {
    let attemptCount = 0;
    
    asMock(chrome.storage.sync.get).mockImplementation(async () => {
      attemptCount++;
      if (attemptCount < 2) {
        return { vault_meta: { version: 2, chunkCount: 2, chunkKeys: ['vault_chunk_0'] } };
      }
      return {
        vault_meta: { 
          version: 2, 
          chunkCount: 1, 
          chunkKeys: ['vault_chunk_0'],
          checksum: 'test-checksum',
          timestamp: Date.now()
        },
        vault_chunk_0: 'compressed-data'
      };
    });

    asMock(chrome.storage.local.get).mockResolvedValue({
      vault_local: [createMockVaultItem(1, 'Backup Tab')]
    });

    const { vaultService } = await import('../../services/vaultService');
    const result = await vaultService.loadVault({ syncEnabled: true });

    expect(attemptCount).toBe(2);
    expect(result.fallbackToLocal).toBe(true);
    expect(result.vault).toHaveLength(1);
    expect(result.vault[0].title).toBe('Backup Tab');
  });

  it('falls back to local after max retries', async () => {
    asMock(chrome.storage.sync.get).mockResolvedValue({
      vault_meta: { version: 2, chunkCount: 2, chunkKeys: ['vault_chunk_0'] }
    });

    asMock(chrome.storage.local.get).mockResolvedValue({
      vault_local: [createMockVaultItem(1, 'Backup Tab')]
    });

    const { vaultService } = await import('../../services/vaultService');
    const result = await vaultService.loadVault({ syncEnabled: true });

    expect(result.fallbackToLocal).toBe(true);
    expect(result.vault).toHaveLength(1);
  });
});

describe('recoverVaultSync', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    asMock(chrome.storage.local.get).mockResolvedValue({ vault_local: [] });
  });

  it('clears all existing chunks before recovery', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];
    const removedKeys: string[] = [];

    asMock(chrome.storage.sync.get).mockImplementation(async (keys: unknown) => {
      if (keys === null) {
        return {
          vault_meta: { version: 2, chunkCount: 1, chunkKeys: ['vault_chunk_0'] },
          vault_chunk_0: 'old-corrupted-data',
          other_key: 'should-not-be-removed'
        };
      }
      return {
        vault_meta: { version: 2, chunkCount: 1, chunkKeys: ['vault_chunk_0'] }
      };
    });

    asMock(chrome.storage.sync.remove).mockImplementation(async (keys: unknown) => {
      if (Array.isArray(keys)) {
        removedKeys.push(...keys);
      }
    });

    asMock(chrome.storage.sync.set).mockResolvedValue(undefined);
    asMock(chrome.storage.sync.getBytesInUse).mockResolvedValue(1000);
    asMock(chrome.storage.local.set).mockResolvedValue(undefined);

    const { vaultService } = await import('../../services/vaultService');
    const result = await vaultService.recoverVaultSync(vault);

    expect(result.success).toBe(true);
    expect(removedKeys).toContain('vault_meta');
    expect(removedKeys).toContain('vault_chunk_0');
  });

  it('attempts fresh save after clearing', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];

    asMock(chrome.storage.sync.get).mockResolvedValue({});
    asMock(chrome.storage.sync.remove).mockResolvedValue(undefined);
    asMock(chrome.storage.sync.set).mockResolvedValue(undefined);
    asMock(chrome.storage.sync.getBytesInUse).mockResolvedValue(1000);
    asMock(chrome.storage.local.set).mockResolvedValue(undefined);

    const { vaultService } = await import('../../services/vaultService');
    const result = await vaultService.recoverVaultSync(vault);

    expect(result.success).toBe(true);
    expect(chrome.storage.sync.set).toHaveBeenCalled();
  });
});

describe('vaultService sync operations', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    asMock(chrome.storage.local.get).mockResolvedValue({ vault_local: [] });
  });

  it('returns early if sync is disabled', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];

    asMock(chrome.storage.sync.get).mockResolvedValue({});
    asMock(chrome.storage.local.get).mockResolvedValue({
      vault_local: vault
    });

    const { vaultService } = await import('../../services/vaultService');
    const result = await vaultService.loadVault({ syncEnabled: false });

    expect(result.fallbackToLocal).toBeFalsy();
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
  });

  it('attempts recovery when sync enabled', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];

    asMock(chrome.storage.sync.get).mockResolvedValue({});
    asMock(chrome.storage.sync.remove).mockResolvedValue(undefined);
    asMock(chrome.storage.sync.set).mockResolvedValue(undefined);
    asMock(chrome.storage.sync.getBytesInUse).mockResolvedValue(1000);
    asMock(chrome.storage.local.set).mockResolvedValue(undefined);

    const { vaultService } = await import('../../services/vaultService');
    const result = await vaultService.recoverVaultSync(vault);

    expect(result.success).toBe(true);
  });
});

describe('syncRecovered state', () => {
  it('initializes as false', async () => {
    const { useStore } = await import('../useStore');
    const state = useStore.getState();
    expect(state.syncRecovered).toBe(false);
  });

  it('clearSyncRecovered sets state to false', async () => {
    const { useStore } = await import('../useStore');
    
    useStore.setState({ syncRecovered: true });
    expect(useStore.getState().syncRecovered).toBe(true);
    
    useStore.getState().clearSyncRecovered();
    expect(useStore.getState().syncRecovered).toBe(false);
  });
});

describe('effectiveSyncEnabled type simplification', () => {
  it('is always boolean, never undefined', async () => {
    const { useStore } = await import('../useStore');
    const state = useStore.getState();
    
    expect(typeof state.effectiveSyncEnabled).toBe('boolean');
    expect(state.effectiveSyncEnabled).not.toBeUndefined();
  });

  it('defaults to true on fresh state', async () => {
    const { useStore } = await import('../useStore');
    const state = useStore.getState();
    
    expect(state.effectiveSyncEnabled).toBe(true);
  });
});

describe('fallback with settings consistency', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('loads vaultSyncEnabled from settings', async () => {
    asMock(chrome.storage.sync.get).mockResolvedValue({
      appearanceSettings: {
        theme: 'dark',
        vaultSyncEnabled: true,
        uiScale: 1,
        settingsScale: 1,
        tabDensity: 'normal',
        animationIntensity: 'full',
        showFavicons: true,
        showAudioIndicators: 'both',
        showFrozenIndicators: true,
        showActiveIndicator: true,
        showTabCount: true,
        accentColor: 'gx-accent',
        borderRadius: 'medium',
        compactGroupHeaders: false,
        buttonSize: 'medium',
        iconPack: 'gx',
        dragOpacity: 0.5,
        loadingSpinnerStyle: 'pulse',
        menuPosition: 'left',
        faviconSource: 'google',
        faviconFallback: 'duckduckgo',
        faviconSize: '32',
        sortGroupsByCount: true,
        sortVaultGroupsByCount: true,
      }
    });
    
    asMock(chrome.storage.sync.set).mockResolvedValue(undefined);

    const { settingsService } = await import('../../services/settingsService');
    const settings = await settingsService.loadSettings();
    
    expect((settings.appearanceSettings as { vaultSyncEnabled: boolean })?.vaultSyncEnabled).toBe(true);
  });

  it('propagates error when sync storage fails', async () => {
    asMock(chrome.storage.sync.get).mockRejectedValue(new Error('Sync unavailable'));

    const { settingsService } = await import('../../services/settingsService');
    
    await expect(settingsService.loadSettings()).rejects.toThrow('Sync unavailable');
  });
});
