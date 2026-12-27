import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import LZString from 'lz-string';

const VAULT_META_KEY = 'vault_meta';
const VAULT_CHUNK_PREFIX = 'vault_chunk_';
const VAULT_LOCAL_KEY = 'vault_local';
const LEGACY_VAULT_KEY = 'vault';

const mockSyncStorage: Record<string, unknown> = {};
const mockLocalStorage: Record<string, unknown> = {};

vi.stubGlobal('chrome', {
  storage: {
    sync: {
      get: vi.fn(async (keys: string[] | null) => {
        if (keys === null) return { ...mockSyncStorage };
        const result: Record<string, unknown> = {};
        (Array.isArray(keys) ? keys : [keys]).forEach(k => {
          if (mockSyncStorage[k] !== undefined) result[k] = mockSyncStorage[k];
        });
        return result;
      }),
      set: vi.fn(async (data: Record<string, unknown>) => {
        Object.assign(mockSyncStorage, data);
      }),
      remove: vi.fn(async (keys: string | string[]) => {
        (Array.isArray(keys) ? keys : [keys]).forEach(k => delete mockSyncStorage[k]);
      }),
      getBytesInUse: vi.fn(async (keys: string[] | null) => {
        if (keys === null) {
          return JSON.stringify(mockSyncStorage).length;
        }
        let total = 0;
        keys.forEach(k => {
          if (mockSyncStorage[k] !== undefined) {
            total += JSON.stringify(mockSyncStorage[k]).length + k.length;
          }
        });
        return total;
      }),
    },
    local: {
      get: vi.fn(async (keys: string[]) => {
        const result: Record<string, unknown> = {};
        keys.forEach(k => {
          if (mockLocalStorage[k] !== undefined) result[k] = mockLocalStorage[k];
        });
        return result;
      }),
      set: vi.fn(async (data: Record<string, unknown>) => {
        Object.assign(mockLocalStorage, data);
      }),
      remove: vi.fn(async (keys: string | string[]) => {
        (Array.isArray(keys) ? keys : [keys]).forEach(k => delete mockLocalStorage[k]);
      }),
      getBytesInUse: vi.fn(async () => JSON.stringify(mockLocalStorage).length),
    },
  },
});

import {
  saveVault,
  loadVault,
  getVaultQuota,
  toggleSyncMode,
  migrateFromLegacy,
  getStorageStats,
} from '../vaultStorage';
import { KEY_ORDER } from '../../services/vaultService';
import { isVaultUrlSaved } from '../vaultConnection';
import type { VaultItem } from '../../types/index';

const clearMockStorage = () => {
  Object.keys(mockSyncStorage).forEach(k => delete mockSyncStorage[k]);
  Object.keys(mockLocalStorage).forEach(k => delete mockLocalStorage[k]);
};

const getStoredPayload = (): string => {
  const meta = mockSyncStorage[VAULT_META_KEY] as { chunkKeys?: string[]; chunkCount?: number } | undefined;
  if (!meta) throw new Error('No vault metadata found in sync storage');

  const keys = meta.chunkKeys ?? Array.from(
    { length: meta.chunkCount ?? 0 },
    (_, i) => `${VAULT_CHUNK_PREFIX}${i}`
  );
  const compressed = keys.map((key) => {
    const chunk = mockSyncStorage[key];
    if (typeof chunk !== 'string') throw new Error(`Missing vault chunk: ${key}`);
    return chunk;
  }).join('');
  const payload = LZString.decompressFromUTF16(compressed);
  if (!payload) throw new Error('Failed to decompress stored vault payload');
  return payload;
};

beforeEach(() => {
  vi.clearAllMocks();
  clearMockStorage();
});

const createMockVaultItem = (id: number, title: string): VaultItem => ({
  id: `vault-tab-${id}-${Date.now()}`,
  title,
  url: `https://example${id}.com`,
  favicon: '',
  savedAt: Date.now(),
  originalId: id,
} as VaultItem);

describe('vaultStorage - saveVault', () => {
  it('saves to local storage when sync is disabled', async () => {
    const vault = [createMockVaultItem(1, 'Tab 1')];
    
    const result = await saveVault(vault, { syncEnabled: false });
    
    expect(result.success).toBe(true);
    expect(mockLocalStorage[VAULT_LOCAL_KEY]).toEqual(vault);
  });

  it('saves compressed chunks to sync storage when enabled', async () => {
    const vault = [createMockVaultItem(1, 'Tab 1'), createMockVaultItem(2, 'Tab 2')];
    
    const result = await saveVault(vault, { syncEnabled: true });
    
    expect(result.success).toBe(true);
    expect(mockSyncStorage[VAULT_META_KEY]).toBeDefined();
    
    const meta = mockSyncStorage[VAULT_META_KEY] as any;
    expect(meta.version).toBe(3);
    expect(meta.chunkCount).toBeGreaterThan(0);
    expect(meta.checksum).toBeDefined();
    expect(meta.compressed).toBe(true);
  });

  it('creates backup in local storage even when sync is enabled', async () => {
    const vault = [createMockVaultItem(1, 'Tab 1')];
    
    await saveVault(vault, { syncEnabled: true });
    
    expect(mockLocalStorage[VAULT_LOCAL_KEY]).toEqual(vault);
  });
});

describe('vaultStorage - loadVault', () => {
  it('loads from local storage when sync is disabled', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];
    mockLocalStorage[VAULT_LOCAL_KEY] = vault;
    
    const { vault: loaded } = await loadVault({ syncEnabled: false });
    
    expect(loaded).toEqual(vault);
  });

  it('loads and decompresses from sync storage when enabled', async () => {
    const vault = [createMockVaultItem(1, 'Synced Tab'), createMockVaultItem(2, 'Another Tab')];
    
    await saveVault(vault, { syncEnabled: true });
    
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(loaded).toHaveLength(2);
    expect(loaded[0].title).toBe('Synced Tab');
    expect(loaded[1].title).toBe('Another Tab');
  });

  it('returns empty array when no data exists', async () => {
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(loaded).toEqual([]);
  });

  it('falls back to backup when sync data is corrupted', async () => {
    const backup = [createMockVaultItem(1, 'Backup Tab')];
    mockLocalStorage[VAULT_LOCAL_KEY] = backup;
    
    mockSyncStorage[VAULT_META_KEY] = {
      version: 2,
      chunkCount: 1,
      checksum: 'invalid',
      timestamp: Date.now(),
      compressed: true,
    };
    mockSyncStorage[`${VAULT_CHUNK_PREFIX}0`] = 'corrupted_data';
    
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(loaded).toEqual(backup);
  });
});

describe('vaultStorage - getVaultQuota', () => {
  it('returns quota info with correct structure', async () => {
    const quota = await getVaultQuota();
    
    expect(quota).toHaveProperty('used');
    expect(quota).toHaveProperty('available');
    expect(quota).toHaveProperty('total');
    expect(quota).toHaveProperty('percentage');
    expect(quota).toHaveProperty('warningLevel');
    expect(quota).toHaveProperty('orphanedChunks');
    expect(typeof quota.used).toBe('number');
    expect(typeof quota.percentage).toBe('number');
  });

  it('returns "none" warning level when usage is low', async () => {
    const quota = await getVaultQuota();
    
    expect(quota.warningLevel).toBe('none');
  });
});

describe('vaultStorage - toggleSyncMode', () => {
  it('moves data from local to sync when enabling', async () => {
    const vault = [createMockVaultItem(1, 'Local Tab')];
    
    const result = await toggleSyncMode(vault, true);
    
    expect(result.success).toBe(true);
    expect(mockSyncStorage[VAULT_META_KEY]).toBeDefined();
  });

  it('moves data from sync to local when disabling', async () => {
    const vault = [createMockVaultItem(1, 'Synced Tab')];
    await saveVault(vault, { syncEnabled: true });
    
    const result = await toggleSyncMode(vault, false);
    
    expect(result.success).toBe(true);
    expect(mockLocalStorage[VAULT_LOCAL_KEY]).toEqual(vault);
    expect(mockSyncStorage[VAULT_META_KEY]).toBeUndefined();
  });
});

describe('vaultStorage - migrateFromLegacy', () => {
  it('returns no migration needed when already on v3', async () => {
    mockSyncStorage[VAULT_META_KEY] = { version: 3 };
    
    const result = await migrateFromLegacy({ syncEnabled: true });
    
    expect(result.migrated).toBe(false);
    expect(result.from).toBe('none');
  });

  it('migrates sync legacy vault to new format', async () => {
    const legacyVault = [createMockVaultItem(1, 'Legacy Tab')];
    mockSyncStorage[LEGACY_VAULT_KEY] = legacyVault;
    
    const result = await migrateFromLegacy({ syncEnabled: true });
    
    expect(result.migrated).toBe(true);
    expect(result.itemCount).toBe(1);
    expect(result.from).toBe('sync_legacy');
    expect(mockSyncStorage[LEGACY_VAULT_KEY]).toBeUndefined();
    expect(mockSyncStorage[VAULT_META_KEY]).toBeDefined();
  });

  it('migrates local legacy vault when sync disabled', async () => {
    const legacyVault = [createMockVaultItem(1, 'Local Legacy')];
    mockLocalStorage[LEGACY_VAULT_KEY] = legacyVault;
    
    const result = await migrateFromLegacy({ syncEnabled: false });
    
    expect(result.migrated).toBe(true);
    expect(result.from).toBe('local_legacy');
  });
});

describe('vaultStorage - getStorageStats', () => {
  it('returns storage statistics', async () => {
    const vault = [createMockVaultItem(1, 'Test')];
    mockLocalStorage[VAULT_LOCAL_KEY] = vault;
    
    const stats = await getStorageStats();
    
    expect(stats).toHaveProperty('syncUsed');
    expect(stats).toHaveProperty('syncTotal');
    expect(stats).toHaveProperty('localUsed');
    expect(stats).toHaveProperty('vaultItemCount');
    expect(stats.vaultItemCount).toBe(1);
  });
});

describe('vaultStorage - compression', () => {
  it('compresses data significantly for larger vaults', async () => {
    const largeVault: VaultItem[] = [];
    for (let i = 0; i < 20; i++) {
      largeVault.push(createMockVaultItem(i, `Tab with a longer title ${i} to ensure compression works well`));
    }
    
    const jsonSize = JSON.stringify(largeVault).length;
    
    await saveVault(largeVault, { syncEnabled: true });
    
    const meta = mockSyncStorage[VAULT_META_KEY] as any;
    let compressedSize = 0;
    for (let i = 0; i < meta.chunkCount; i++) {
      compressedSize += (mockSyncStorage[`${VAULT_CHUNK_PREFIX}${i}`] as string).length * 2;
    }
    
    expect(compressedSize).toBeLessThan(jsonSize);
  });

  it('round-trips data correctly through compression', async () => {
    const vault = [
      createMockVaultItem(1, 'Special chars: 日本語 émojis 🎉'),
      createMockVaultItem(2, 'Long URL with params'),
    ];
    (vault[1] as any).url = 'https://example.com/path?query=value&foo=bar#anchor';
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(loaded[0].title).toBe('Special chars: 日本語 émojis 🎉');
    expect((loaded[1] as any).url).toBe('https://example.com/path?query=value&foo=bar#anchor');
  });

  it('writes a normalized payload substantially smaller than raw vault JSON', async () => {
    const largeVault: VaultItem[] = [];
    for (let i = 0; i < 20; i++) {
      const item = createMockVaultItem(i, `Tab ${i}`);
      (item as any).url = `https://www.example.com/page/${i}?utm_source=newsletter&utm_medium=email&utm_campaign=launch&id=${i}`;
      largeVault.push(item);
    }

    const rawSize = JSON.stringify(largeVault).length;

    await saveVault(largeVault, { syncEnabled: true });

    const payload = getStoredPayload();
    expect(payload.length).toBeLessThan(rawSize * 0.6);
    expect(payload).not.toContain('www.example.com');
    expect(payload).not.toContain('utm_source');
    expect(payload).not.toContain('utm_medium');
    expect(payload).not.toContain('utm_campaign');
  });
});

describe('vaultStorage - chunking', () => {
  it('creates at least one chunk for any vault', async () => {
    const vault: VaultItem[] = [];
    for (let i = 0; i < 50; i++) {
      vault.push(createMockVaultItem(i, `Tab ${i} with enough content to require chunking`));
    }
    
    await saveVault(vault, { syncEnabled: true });
    
    const meta = mockSyncStorage[VAULT_META_KEY] as any;
    expect(meta.chunkCount).toBeGreaterThanOrEqual(1);
    
    for (let i = 0; i < meta.chunkCount; i++) {
      expect(mockSyncStorage[`${VAULT_CHUNK_PREFIX}${i}`]).toBeDefined();
    }
  });

  it('reassembles chunks correctly on load', async () => {
    const largeVault: VaultItem[] = [];
    for (let i = 0; i < 50; i++) {
      largeVault.push(createMockVaultItem(i, `Chunked Tab ${i}`));
    }
    
    await saveVault(largeVault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(loaded).toHaveLength(50);
    expect(loaded[0].title).toBe('Chunked Tab 0');
    expect(loaded[49].title).toBe('Chunked Tab 49');
  });
});

describe('vaultStorage - quota fallback', () => {
  let originalChrome: typeof chrome;
  
  beforeEach(() => {
    originalChrome = globalThis.chrome;
  });
  
  afterEach(() => {
    globalThis.chrome = originalChrome;
    vi.restoreAllMocks();
  });
  
  it('falls back to local storage when sync write fails with quota error', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];

    const mockSyncStorageLocal: Record<string, unknown> = {};
    const mockLocalStorageLocal: Record<string, unknown> = {};

    globalThis.chrome = {
      storage: {
        sync: {
          get: vi.fn(async (keys: string[] | null) => {
            if (keys === null) return { ...mockSyncStorageLocal };
            const result: Record<string, unknown> = {};
            (Array.isArray(keys) ? keys : [keys]).forEach(k => {
              if (mockSyncStorageLocal[k] !== undefined) result[k] = mockSyncStorageLocal[k];
            });
            return result;
          }) as unknown as chrome.storage.StorageArea['get'],
          set: vi.fn(async (data: Record<string, unknown>) => {
            throw new Error('QUOTA_BYTES quota exceeded');
          }) as unknown as chrome.storage.StorageArea['set'],
          remove: vi.fn(async () => {}) as unknown as chrome.storage.StorageArea['remove'],
          getBytesInUse: vi.fn(async (keys: string[] | null) => {
            let total = 0;
            if (keys === null) {
              total = JSON.stringify(mockSyncStorageLocal).length;
            } else {
              keys.forEach(k => {
                if (mockSyncStorageLocal[k] !== undefined) {
                  total += JSON.stringify(mockSyncStorageLocal[k]).length + k.length;
                }
              });
            }
            return total;
          }) as unknown as chrome.storage.StorageArea['getBytesInUse'],
        },
        local: {
          get: vi.fn(async () => ({})) as unknown as chrome.storage.StorageArea['get'],
          set: vi.fn(async (data: Record<string, unknown>) => {
            Object.assign(mockLocalStorageLocal, data);
          }) as unknown as chrome.storage.StorageArea['set'],
          remove: vi.fn(async () => {}) as unknown as chrome.storage.StorageArea['remove'],
          getBytesInUse: vi.fn(async () => 0) as unknown as chrome.storage.StorageArea['getBytesInUse'],
        },
      },
    } as typeof chrome;

    const { saveVault: testSaveVault } = await import('../vaultStorage');

    const result = await testSaveVault(vault, { syncEnabled: true });

    expect(result.success).toBe(true);
    expect(result.fallbackToLocal).toBe(true);
    expect(result.warningLevel).toBe('critical');
    expect(mockLocalStorageLocal[VAULT_LOCAL_KEY]).toEqual(vault);
  });
  
  it('falls back to local storage when sync write fails with generic error', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];
    
    const mockSyncStorageLocal: Record<string, unknown> = {};
    const mockLocalStorageLocal: Record<string, unknown> = {};
    
    globalThis.chrome = {
      storage: {
        sync: {
          get: vi.fn(async () => mockSyncStorageLocal) as unknown as chrome.storage.StorageArea['get'],
          set: vi.fn(async () => {
            throw new Error('Storage write failed');
          }) as unknown as chrome.storage.StorageArea['set'],
          remove: vi.fn(async () => {}) as unknown as chrome.storage.StorageArea['remove'],
          getBytesInUse: vi.fn(async () => 0) as unknown as chrome.storage.StorageArea['getBytesInUse'],
        },
        local: {
          get: vi.fn(async () => ({})) as unknown as chrome.storage.StorageArea['get'],
          set: vi.fn(async (data: Record<string, unknown>) => {
            Object.assign(mockLocalStorageLocal, data);
          }) as unknown as chrome.storage.StorageArea['set'],
          remove: vi.fn(async () => {}) as unknown as chrome.storage.StorageArea['remove'],
          getBytesInUse: vi.fn(async () => 0) as unknown as chrome.storage.StorageArea['getBytesInUse'],
        },
      },
    } as typeof chrome;
    
    const { saveVault: testSaveVault } = await import('../vaultStorage');
    
    const result = await testSaveVault(vault, { syncEnabled: true });
    
    expect(result.success).toBe(true);
    expect(result.fallbackToLocal).toBe(true);
    expect(mockLocalStorageLocal[VAULT_LOCAL_KEY]).toEqual(vault);
  });
});

describe('vaultStorage - minification', () => {
  it('saves vault with minified format when enabled', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];
    
    await saveVault(vault, { syncEnabled: true });
    
    const meta = mockSyncStorage[VAULT_META_KEY] as any;
    expect(meta.minified).toBe(true);
  });
  
  it('round-trips minified data correctly', async () => {
    const vault = [
      createMockVaultItem(1, 'Tab One'),
      createMockVaultItem(2, 'Tab Two'),
    ];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(loaded).toHaveLength(2);
    expect(loaded[0].title).toBe('Tab One');
    expect(loaded[1].title).toBe('Tab Two');
    expect(loaded[0].savedAt).toBeDefined();
    expect(loaded[0].originalId).toBeDefined();
  });
});

describe('vaultStorage - compression tiers', () => {
  it('uses full tier by default when space available', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];
    
    const result = await saveVault(vault, { syncEnabled: true });
    
    expect(result.success).toBe(true);
    expect(result.compressionTier).toBeUndefined();
  });
  
  it('stores compression tier in metadata', async () => {
    const vault = [createMockVaultItem(1, 'Test Tab')];
    
    await saveVault(vault, { syncEnabled: true });
    
    const meta = mockSyncStorage[VAULT_META_KEY] as any;
    expect(meta.compressionTier).toBeDefined();
  });
});

describe('vaultStorage - URL normalization', () => {
  const createVaultItemWithUrl = (id: number, url: string): VaultItem => ({
    id: `vault-tab-${id}-${Date.now()}`,
    title: `Tab ${id}`,
    url,
    favicon: '',
    active: false,
    discarded: false,
    windowId: 1,
    index: id,
    groupId: -1,
    muted: false,
    pinned: false,
    audible: false,
    savedAt: Date.now(),
    originalId: id,
  } as VaultItem);

  const getUrl = (item: VaultItem): string => {
    if ('url' in item) return item.url;
    throw new Error('Item has no url');
  };

  it('strips https:// protocol on save and restores on load', async () => {
    const vault = [createVaultItemWithUrl(1, 'https://example.com/page')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://example.com/page');
  });

  it('strips www. prefix on save and keeps normalized url on load', async () => {
    const vault = [createVaultItemWithUrl(1, 'https://www.youtube.com/watch?v=abc')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://youtube.com/watch?v=abc');
  });

  it('does not persist stripped www or tracking parameters in the stored payload', async () => {
    const vault = [
      createVaultItemWithUrl(
        1,
        'https://www.youtube.com/watch?v=abc&utm_source=twitter&utm_medium=social'
      ),
    ];

    await saveVault(vault, { syncEnabled: true });

    const payload = getStoredPayload();
    expect(payload).toContain('youtube.com/watch?v=abc');
    expect(payload).not.toContain('www.youtube.com');
    expect(payload).not.toContain('utm_source');
    expect(payload).not.toContain('utm_medium');
  });

  it('keeps normalized saved URLs connected to the original live URL', async () => {
    const originalUrl = 'https://www.youtube.com/watch?v=abc&utm_source=twitter&utm_medium=social';

    await saveVault([createVaultItemWithUrl(1, originalUrl)], { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });

    expect(isVaultUrlSaved(originalUrl, loaded)).toBe(true);
  });

  it('removes UTM tracking parameters', async () => {
    const vault = [createVaultItemWithUrl(1, 'https://example.com/page?utm_source=twitter&utm_medium=social&id=123')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://example.com/page?id=123');
  });

  it('removes fbclid and gclid tracking parameters', async () => {
    const vault = [createVaultItemWithUrl(1, 'https://example.com/page?fbclid=xyz&gclid=abc&keep=me')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://example.com/page?keep=me');
  });

  it('preserves non-tracking query parameters', async () => {
    const vault = [createVaultItemWithUrl(1, 'https://example.com/page?v=abc&sort=date&filter=new')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toContain('v=abc');
    expect(getUrl(loaded[0])).toContain('sort=date');
    expect(getUrl(loaded[0])).toContain('filter=new');
  });

  it('preserves hash fragments', async () => {
    const vault = [createVaultItemWithUrl(1, 'https://example.com/page#section')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://example.com/page#section');
  });

  it('strips trailing slash from path', async () => {
    const vault = [createVaultItemWithUrl(1, 'https://example.com/page/')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://example.com/page');
  });

  it('handles malformed URLs gracefully', async () => {
    const vault = [createVaultItemWithUrl(1, 'not-a-valid-url')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://not-a-valid-url');
  });

  it('handles URLs with ports', async () => {
    const vault = [createVaultItemWithUrl(1, 'https://localhost:3000/app')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://localhost:3000/app');
  });

  it('preserves http protocol across save/load', async () => {
    const vault = [createVaultItemWithUrl(1, 'http://example.com/page')];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('http://example.com/page');
  });

  it('preserves non-HTTP schemes unchanged', async () => {
    const vault = [
      createVaultItemWithUrl(1, 'chrome://extensions'),
      createVaultItemWithUrl(2, 'file:///home/user/document.pdf'),
      createVaultItemWithUrl(3, 'about:blank'),
    ];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('chrome://extensions');
    expect(getUrl(loaded[1])).toBe('file:///home/user/document.pdf');
    expect(getUrl(loaded[2])).toBe('about:blank');
  });

});

describe('vaultStorage - domain deduplication', () => {
  const createVaultItemWithUrl = (id: number, url: string): VaultItem => ({
    id: `vault-tab-${id}-${Date.now()}`,
    title: `Tab ${id}`,
    url,
    favicon: '',
    active: false,
    discarded: false,
    windowId: 1,
    index: id,
    groupId: -1,
    muted: false,
    pinned: false,
    audible: false,
    savedAt: Date.now(),
    originalId: id,
  } as VaultItem);

  const getUrl = (item: VaultItem): string => {
    if ('url' in item) return item.url;
    throw new Error('Item has no url');
  };

  it('uses domain deduplication for vaults with 3+ items and repeated domains', async () => {
    const vault = [
      createVaultItemWithUrl(1, 'https://youtube.com/watch?v=abc'),
      createVaultItemWithUrl(2, 'https://youtube.com/watch?v=def'),
      createVaultItemWithUrl(3, 'https://youtube.com/channel/xyz'),
    ];
    
    await saveVault(vault, { syncEnabled: true });
    
    const meta = mockSyncStorage[VAULT_META_KEY] as any;
    expect(meta.domainDedup).toBe(true);
  });

  it('round-trips domain-deduplicated data correctly', async () => {
    const vault = [
      createVaultItemWithUrl(1, 'https://youtube.com/watch?v=abc'),
      createVaultItemWithUrl(2, 'https://youtube.com/watch?v=def'),
      createVaultItemWithUrl(3, 'https://github.com/user/repo'),
    ];
    
    await saveVault(vault, { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(loaded).toHaveLength(3);
    expect(getUrl(loaded[0])).toBe('https://youtube.com/watch?v=abc');
    expect(getUrl(loaded[1])).toBe('https://youtube.com/watch?v=def');
    expect(getUrl(loaded[2])).toBe('https://github.com/user/repo');
  });

  it('does not retain original www or tracking URLs in domain-deduplicated payloads', async () => {
    const vault = [
      createVaultItemWithUrl(1, 'https://www.youtube.com/watch?v=abc&utm_source=twitter'),
      createVaultItemWithUrl(2, 'https://www.youtube.com/watch?v=def&utm_medium=social'),
      createVaultItemWithUrl(3, 'https://www.youtube.com/watch?v=ghi&utm_campaign=launch'),
    ];

    await saveVault(vault, { syncEnabled: true });

    const meta = mockSyncStorage[VAULT_META_KEY] as any;
    expect(meta.domainDedup).toBe(true);

    const payload = getStoredPayload();
    expect(payload).toContain('youtube.com');
    expect(payload).not.toContain('www.youtube.com');
    expect(payload).not.toContain('utm_source');
    expect(payload).not.toContain('utm_medium');
    expect(payload).not.toContain('utm_campaign');
  });



  it('falls back to simple minification for small vaults', async () => {
    const vault = [
      createVaultItemWithUrl(1, 'https://youtube.com/watch?v=abc'),
      createVaultItemWithUrl(2, 'https://github.com/user/repo'),
    ];
    
    await saveVault(vault, { syncEnabled: true });
    
    const meta = mockSyncStorage[VAULT_META_KEY] as any;
    expect(meta.domainDedup).toBeFalsy();
  });

  it('handles islands with multiple tabs in domain-deduplicated format', async () => {
    const island: VaultItem = {
      id: `vault-group-1-${Date.now()}`,
      title: 'YouTube Group',
      color: 'blue',
      collapsed: false,
      tabs: [
        { id: 'v-tab-1', title: 'Video 1', url: 'https://youtube.com/watch?v=abc', favicon: '', savedAt: Date.now(), originalId: 1 },
        { id: 'v-tab-2', title: 'Video 2', url: 'https://youtube.com/watch?v=def', favicon: '', savedAt: Date.now(), originalId: 2 },
        { id: 'v-tab-3', title: 'Video 3', url: 'https://youtube.com/watch?v=ghi', favicon: '', savedAt: Date.now(), originalId: 3 },
      ],
      savedAt: Date.now(),
      originalId: 1,
    };
    
    await saveVault([island], { syncEnabled: true });
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(loaded).toHaveLength(1);
    expect('tabs' in loaded[0]).toBe(true);
    if ('tabs' in loaded[0]) {
      expect(loaded[0].tabs).toHaveLength(3);
      expect(loaded[0].tabs[0].url).toBe('https://youtube.com/watch?v=abc');
      expect(loaded[0].tabs[1].url).toBe('https://youtube.com/watch?v=def');
      expect(loaded[0].tabs[2].url).toBe('https://youtube.com/watch?v=ghi');
    }
  });
});

describe('vaultStorage - backward compatibility', () => {
  const createVaultItemWithUrl = (id: number, url: string): VaultItem => ({
    id: `vault-tab-${id}-${Date.now()}`,
    title: `Tab ${id}`,
    url,
    favicon: '',
    savedAt: Date.now(),
    originalId: id,
  } as VaultItem);

  const getUrl = (item: VaultItem): string => {
    if ('url' in item) return item.url;
    throw new Error('Item has no url');
  };

  it('loads old minified format without protocol markers', async () => {
    const originalUrl = 'example.com/page';
    const item = createVaultItemWithUrl(1, originalUrl) as unknown as Record<string, unknown>;
    
    // Build legacy minified using same key order as vaultService implementation
    const legacyMinified = [[
      ...KEY_ORDER.map(key => key === 'url' ? originalUrl : (item[key] ?? null))
    ]];
    
    const legacyJson = JSON.stringify(legacyMinified);
    const compressed = LZString.compressToUTF16(legacyJson);
    
    const encoder = new TextEncoder();
    const buffer = encoder.encode(legacyJson);
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const checksum = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    
    mockSyncStorage[VAULT_META_KEY] = {
      version: 3,
      chunkCount: 1,
      chunkKeys: ['vault_chunk_0'],
      checksum,
      timestamp: Date.now(),
      compressed: true,
      minified: true,
      domainDedup: false,
    };
    mockSyncStorage['vault_chunk_0'] = compressed;
    
    const { vault: loaded } = await loadVault({ syncEnabled: true });
    
    expect(getUrl(loaded[0])).toBe('https://example.com/page');
  });

  it('loads legacy unminified format', async () => {
    const legacyVault = [createVaultItemWithUrl(1, 'https://example.com/page')];
    
    const legacyData = JSON.stringify(legacyVault);
    const encoder = new TextEncoder();
    const buffer = encoder.encode(legacyData);
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const checksum = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    
    const meta = {
      version: 3,
      chunkCount: 1,
      chunkKeys: ['vault_chunk_0'],
      checksum,
      timestamp: Date.now(),
      compressed: true,
      minified: false,
    };
    
    const compressed = LZString.compressToUTF16(legacyData);
    
    mockSyncStorage[VAULT_META_KEY] = meta;
    mockSyncStorage['vault_chunk_0'] = compressed;
    
    const { vault: loaded } = await loadVault({ syncEnabled: true });

    expect(loaded).toHaveLength(1);
    expect(getUrl(loaded[0])).toBe('https://example.com/page');
  });

  it('migrates old v2 minified format (17 elements) to new format correctly', async () => {
    const originalUrl = 'https://example.com/page';
    const timestamp = 1234567890;
    const tabId = 383460861;

    // Old v2 format: 17 elements
    const oldMinifiedTab = [
      `vault-${tabId}-${timestamp}`, // id (0)
      'Test Tab',                     // title (1)
      originalUrl,                    // url (2)
      '',                             // favicon (3)
      timestamp,                      // savedAt (4)
      tabId,                          // originalId (5)
      null,                           // color (6)
      null,                           // collapsed (7)
      null,                           // tabs (8) - null means it's a tab, not an island
      false,                          // active (9)
      true,                           // discarded (10) - should become wasFrozen: true
      999999,                         // windowId (11) - THIS WAS CORRUPTING wasFrozen!
      0,                              // index (12)
      -1,                             // groupId (13)
      false,                          // muted (14)
      false,                          // pinned (15)
      false                           // audible (16)
    ];

    // Note: data[8] is null, so this is a tab, not an island
    const legacyMinified = [oldMinifiedTab];
    const legacyJson = JSON.stringify(legacyMinified);
    const compressed = LZString.compressToUTF16(legacyJson);

    const encoder = new TextEncoder();
    const buffer = encoder.encode(legacyJson);
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const checksum = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    mockSyncStorage[VAULT_META_KEY] = {
      version: 3,
      chunkCount: 1,
      chunkKeys: ['vault_chunk_0'],
      checksum,
      timestamp: Date.now(),
      compressed: true,
      minified: true,
      domainDedup: false,
    };
    mockSyncStorage['vault_chunk_0'] = compressed;

    const { vault: loaded } = await loadVault({ syncEnabled: true });

    expect(loaded).toHaveLength(1);
    const tab = loaded[0] as { url: string; wasFrozen?: boolean; wasPinned?: boolean; wasMuted?: boolean };

    // wasFrozen should be true (from discarded), NOT 999999 (from windowId)
    expect(tab.wasFrozen).toBe(true);
    expect(typeof tab.wasFrozen).toBe('boolean');
    expect(tab.wasPinned).toBe(false);
    expect(tab.wasMuted).toBe(false);
    expect(tab.url).toBe('https://example.com/page');
  });

  it('sanitizes corrupted boolean fields to false', async () => {
    const timestamp = 1234567890;

    // New format but with corrupted wasFrozen as a number (simulating already-corrupted data)
    const corruptedMinifiedTab = [
      'vault-123',        // id
      'Test Tab',         // title
      'https://example.com', // url
      '',                 // favicon
      timestamp,          // savedAt
      123,                // originalId
      null,               // color
      null,               // collapsed
      null,               // tabs - null means it's a tab
      'invalid',          // wasPinned - should be sanitized to false
      999999,             // wasMuted - should be sanitized to false
      383460849           // wasFrozen - should be sanitized to false
    ];

    const minified = [corruptedMinifiedTab];
    const json = JSON.stringify(minified);
    const compressed = LZString.compressToUTF16(json);

    const encoder = new TextEncoder();
    const buffer = encoder.encode(json);
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const checksum = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    mockSyncStorage[VAULT_META_KEY] = {
      version: 3,
      chunkCount: 1,
      chunkKeys: ['vault_chunk_0'],
      checksum,
      timestamp: Date.now(),
      compressed: true,
      minified: true,
      domainDedup: false,
    };
    mockSyncStorage['vault_chunk_0'] = compressed;

    const { vault: loaded } = await loadVault({ syncEnabled: true });

    expect(loaded).toHaveLength(1);
    const tab = loaded[0] as { wasFrozen?: boolean; wasPinned?: boolean; wasMuted?: boolean };

    // All corrupted fields should be sanitized to false
    expect(tab.wasFrozen).toBe(false);
    expect(tab.wasPinned).toBe(false);
    expect(tab.wasMuted).toBe(false);
    expect(typeof tab.wasFrozen).toBe('boolean');
    expect(typeof tab.wasPinned).toBe('boolean');
    expect(typeof tab.wasMuted).toBe('boolean');
  });
});
