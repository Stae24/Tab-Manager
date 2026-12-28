import { describe, it, expect, vi, beforeEach } from 'vitest';
import LZString from 'lz-string';
import type { Tab, VaultTab } from '../../types/index';

const syncStore: Record<string, any> = {};
const localStore: Record<string, any> = {};

const mockStorageSyncGet = vi.fn().mockImplementation((keys) => {
    const result: Record<string, any> = {};
    if (typeof keys === 'string') {
        result[keys] = syncStore[keys];
    } else if (Array.isArray(keys)) {
        keys.forEach(k => {
            if (syncStore[k] !== undefined) result[k] = syncStore[k];
        });
    } else {
        Object.assign(result, syncStore);
    }
    return Promise.resolve(result);
});
const mockStorageSyncSet = vi.fn().mockImplementation((data) => {
    Object.assign(syncStore, data);
    return Promise.resolve();
});
const mockStorageSyncRemove = vi.fn().mockImplementation((keys) => {
    if (typeof keys === 'string') delete syncStore[keys];
    else if (Array.isArray(keys)) keys.forEach(k => delete syncStore[k]);
    return Promise.resolve();
});
const mockStorageSyncGetBytesInUse = vi.fn().mockResolvedValue(0);

const mockStorageLocalGet = vi.fn().mockImplementation((keys) => {
    const result: Record<string, any> = {};
    if (typeof keys === 'string') {
        result[keys] = localStore[keys];
    } else if (Array.isArray(keys)) {
        keys.forEach(k => {
            if (localStore[k] !== undefined) result[k] = localStore[k];
        });
    } else {
        Object.assign(result, localStore);
    }
    return Promise.resolve(result);
});
const mockStorageLocalSet = vi.fn().mockImplementation((data) => {
    Object.assign(localStore, data);
    return Promise.resolve();
});
const mockStorageLocalRemove = vi.fn().mockImplementation((keys) => {
    if (typeof keys === 'string') delete localStore[keys];
    else if (Array.isArray(keys)) keys.forEach(k => delete localStore[k]);
    return Promise.resolve();
});

vi.stubGlobal('chrome', {
    storage: {
        sync: {
            get: mockStorageSyncGet,
            set: mockStorageSyncSet,
            remove: mockStorageSyncRemove,
            getBytesInUse: mockStorageSyncGetBytesInUse,
        },
        local: {
            get: mockStorageLocalGet,
            set: mockStorageLocalSet,
            remove: mockStorageLocalRemove,
        },
    },
});

vi.mock('../quotaService', () => ({
    quotaService: {
        getVaultQuota: vi.fn(),
        cleanupOrphanedChunks: vi.fn().mockResolvedValue(undefined),
    }
}));

vi.mock('../../utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
    }
}));

// Mock crypto.subtle for checksums
const globalWithCrypto = globalThis as unknown as {
    crypto?: { subtle?: Record<string, unknown> };
};
if (!globalWithCrypto.crypto) {
    globalWithCrypto.crypto = {
        subtle: {
            digest: vi.fn().mockResolvedValue(new Uint8Array(32).buffer),
        }
    };
} else if (!globalWithCrypto.crypto.subtle) {
    globalWithCrypto.crypto.subtle = {
        digest: vi.fn().mockResolvedValue(new Uint8Array(32).buffer),
    };
}

const createMockVaultItem = (overrides: Partial<any> = {}): any => ({
    id: 'test-id',
    title: 'Test Title',
    url: 'https://example.com',
    favicon: 'https://example.com/favicon.ico',
    active: false,
    discarded: false,
    windowId: 1,
    index: 0,
    groupId: -1,
    savedAt: Date.now(),
    originalId: 'original-id',
    ...overrides
});


type MockFn = ReturnType<typeof vi.fn>;
const asMock = <T>(fn: T): MockFn => fn as unknown as MockFn;

describe('vaultService - Advanced Logic', () => {
    let vaultService: typeof import('../vaultService').vaultService;

    beforeEach(async () => {
        vi.restoreAllMocks();
        vi.clearAllMocks();
        vi.resetModules();

        vaultService = (await import('../vaultService')).vaultService;

        // Reset stores without changing reference
        Object.keys(syncStore).forEach(k => delete syncStore[k]);
        Object.keys(localStore).forEach(k => delete localStore[k]);

        const quotaService = (await import('../quotaService')).quotaService;
        asMock(quotaService.getVaultQuota).mockResolvedValue({
            used: 0,
            total: 102400,
            available: 102400,
            percentage: 0,
            warningLevel: 'none'
        });
    });

    describe('Migration', () => {
        const LEGACY_VAULT_KEY = 'vault';
        it('migrates from legacy local storage', async () => {
            const legacyVault = [createMockVaultItem({ title: 'Legacy' })];
            localStore[LEGACY_VAULT_KEY] = legacyVault;

            const result = await vaultService.migrateFromLegacy({ syncEnabled: true });

            expect(result.migrated).toBe(true);
            expect(result.itemCount).toBe(1);
            expect(result.from).toBe('local_legacy');
        });

        it('migrates from legacy sync storage', async () => {
            const legacyVault = [createMockVaultItem({ title: 'Sync Legacy' })];
            syncStore[LEGACY_VAULT_KEY] = legacyVault;

            const result = await vaultService.migrateFromLegacy({ syncEnabled: true });

            expect(result.migrated).toBe(true);
            expect(result.itemCount).toBe(1);
            expect(result.from).toBe('sync_legacy');
        });
    });

    describe('Minification and Domain Deduplication', () => {
        it('minifies and expands vault data correctly', async () => {
            const vault = [
                createMockVaultItem({ id: '1', title: 'T1', url: 'https://a.com' }),
                createMockVaultItem({ id: '2', title: 'T2', url: 'https://b.com' }),
                createMockVaultItem({ id: '3', title: 'T3', url: 'https://a.com/page2' })
            ];

            await vaultService.saveVault(vault, { syncEnabled: true });

            const loaded = await vaultService.loadVault({ syncEnabled: true });
            expect(loaded.vault).toHaveLength(3);
            expect((loaded.vault[0] as VaultTab).url).toBe('https://a.com');
        });
    });

    describe('Consecutive Saves', () => {
        it('preserves all items on reload after multiple saves', async () => {
            const vaultABC = [
                createMockVaultItem({ id: '1', title: 'A' }),
                createMockVaultItem({ id: '2', title: 'B' }),
                createMockVaultItem({ id: '3', title: 'C' })
            ];
            const vaultABCD = [
                ...vaultABC,
                createMockVaultItem({ id: '4', title: 'D' })
            ];
            const vaultABCDE = [
                ...vaultABCD,
                createMockVaultItem({ id: '5', title: 'E' })
            ];

            await vaultService.saveVault(vaultABC, { syncEnabled: true });
            await vaultService.saveVault(vaultABCD, { syncEnabled: true });
            await vaultService.saveVault(vaultABCDE, { syncEnabled: true });

            const loaded = await vaultService.loadVault({ syncEnabled: true });
            expect(loaded.vault).toHaveLength(5);
            expect(loaded.vault.map((v: any) => v.id).sort()).toEqual(['1', '2', '3', '4', '5']);
        });

        it('handles concurrent saves without losing data', async () => {
            const vault1 = [createMockVaultItem({ id: '1', title: 'First' })];
            const vault2 = [createMockVaultItem({ id: '2', title: 'Second' })];
            const vault3 = [createMockVaultItem({ id: '3', title: 'Third' })];

            await Promise.all([
                vaultService.saveVault(vault1, { syncEnabled: true }),
                vaultService.saveVault(vault2, { syncEnabled: true }),
                vaultService.saveVault(vault3, { syncEnabled: true })
            ]);

            const loaded = await vaultService.loadVault({ syncEnabled: true });
            expect(loaded.vault).toHaveLength(1);
        });
    });

    describe('Compression Tiers', () => {
        it('falls back to lower compression tiers if vault is too large', async () => {
            const largeVault = Array.from({ length: 15 }, (_, i) => createMockVaultItem({
                id: `v-${i}`,
                favicon: 'data:image/png;base64,' + 'a'.repeat(400)
            }));

            const quotaService = (await import('../quotaService')).quotaService;
            asMock(quotaService.getVaultQuota).mockResolvedValue({
                used: 0,
                available: 5000,
                total: 102400,
                warningLevel: 'none'
            });

            const result = await vaultService.saveVault(largeVault, { syncEnabled: true });

            expect(result.success).toBe(true);
            expect(result.fallbackToLocal).toBeFalsy();
        });
    });

    describe('Sync Mode and Management', () => {
        it('toggles sync mode on', async () => {
            const vault = [createMockVaultItem()];
            const result = await vaultService.toggleSyncMode(vault, true);

            expect(result.success).toBe(true);
            expect(syncStore['vault_meta']).toBeDefined();
        });

        it('toggles sync mode off', async () => {
            const vault = [createMockVaultItem()];
            syncStore['vault_meta'] = { chunkKeys: ['v1'] };
            syncStore['v1'] = 'data';

            const result = await vaultService.toggleSyncMode(vault, false);

            expect(result.success).toBe(true);
            expect(localStore['vault_local']).toEqual(vault);
            expect(syncStore['v1']).toBeUndefined();
        });

        it('handles disableVaultSync failures', async () => {
            const vault = [createMockVaultItem()];
            mockStorageLocalSet.mockRejectedValue(new Error('LOCAL_FAIL'));

            const result = await vaultService.disableVaultSync(vault);

            expect(result.success).toBe(false);
            expect(result.error).toBe('SYNC_FAILED');
        });
    });

    describe('Recovery Failures', () => {
        it("logs failure if recovery doesn't result in sync success", async () => {
            const vault = [createMockVaultItem()];
        // Mock saveVault to return a "success" but with fallbackToLocal (e.g. quota exceeded)
        vi.spyOn(vaultService, 'saveVault').mockResolvedValue({
            success: true,
            fallbackToLocal: true,
            bytesUsed: 100,
            bytesAvailable: 0
        });

        const result = await vaultService.recoverVaultSync(vault);
        expect(result.fallbackToLocal).toBe(true);
    });
});

    describe('Legacy item migration and island minification', () => {
        it('round-trips islands with hints and domain deduplication', async () => {
            const vault = [
                {
                    id: 'vault-group-1',
                    title: 'Group',
                    color: 'blue',
                    collapsed: true,
                    savedAt: 1,
                    originalId: 1,
                    tabs: [
                        { id: 'vault-tab-1', title: 'One', url: 'https://a.com/one', favicon: '', savedAt: 1, originalId: 1, wasPinned: true },
                        { id: 'vault-tab-2', title: 'Two', url: 'https://a.com/two', favicon: '', savedAt: 1, originalId: 2, wasMuted: true, wasFrozen: true }
                    ]
                },
                createMockVaultItem({ id: 'vault-tab-3', title: 'Three', url: 'https://b.com/three' }),
                createMockVaultItem({ id: 'vault-tab-4', title: 'Four', url: 'https://c.com/four' })
            ];

            await vaultService.saveVault(vault, { syncEnabled: true });
            const loaded = await vaultService.loadVault({ syncEnabled: true });

            expect(loaded.vault).toHaveLength(3);
            const loadedGroup = loaded.vault[0];
            if (!('tabs' in loadedGroup)) throw new Error('Expected vault group');
            expect(loadedGroup.tabs.map((t) => t.url)).toEqual(['https://a.com/one', 'https://a.com/two']);
            expect(loadedGroup.collapsed).toBe(true);
            expect(loadedGroup.tabs[0].wasPinned).toBe(true);
            expect(loadedGroup.tabs[1].wasMuted).toBe(true);
            expect(loadedGroup.tabs[1].wasFrozen).toBe(true);
        });

        it('migrates legacy item fields and skips malformed entries on load', async () => {
            const raw = [
                null,
                {
                    id: 'legacy-tab-1',
                    title: 'Legacy Tab',
                    url: 'https://legacy.test',
                    favicon: '',
                    savedAt: 10,
                    originalId: 1,
                    pinned: true,
                    muted: true,
                    discarded: true,
                },
                {
                    id: 'legacy-tab-2',
                    title: 'Nested',
                    url: 'https://nested.test',
                    favicon: '',
                    savedAt: 11,
                    originalId: 2,
                    windowId: 1,
                },
            ];
            const compressed = LZString.compressToUTF16(JSON.stringify(raw));
            const mockDigest = new Uint8Array(32).fill(0);
            const expectedHash = Array.from(mockDigest).map(b => b.toString(16).padStart(2, '0')).join('');
            vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(mockDigest.buffer);
            syncStore['vault_meta'] = {
                version: 3,
                chunkCount: 1,
                chunkKeys: ['vault_chunk_0'],
                checksum: expectedHash,
                timestamp: 123,
                minified: false,
            };
            syncStore['vault_chunk_0'] = compressed;

            const loaded = await vaultService.loadVault({ syncEnabled: true });

            expect(loaded.vault).toHaveLength(2);
            const first = loaded.vault[0] as VaultTab;
            expect(first.id).toBe('legacy-tab-1');
            expect(first.wasPinned).toBe(true);
            expect(first.wasMuted).toBe(true);
            expect(first.wasFrozen).toBe(true);
            expect('pinned' in (first as unknown as Record<string, unknown>)).toBe(false);
        });

        it('expands legacy v2 minified arrays with old key order', async () => {
            const tab = createMockVaultItem({ id: 'v2-old', title: 'Old Format', url: 'https://old.test' });
            const legacyArray = [
                tab.id, tab.title, tab.url, tab.favicon, tab.savedAt, tab.originalId,
                null, null, null, false, false, 1, 0, -1, false, false, false,
            ];
            const compressed = LZString.compressToUTF16(JSON.stringify([legacyArray]));
            const mockDigest = new Uint8Array(32).fill(0);
            const expectedHash = Array.from(mockDigest).map(b => b.toString(16).padStart(2, '0')).join('');
            vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(mockDigest.buffer);
            syncStore['vault_meta'] = {
                version: 2,
                chunkCount: 1,
                chunkKeys: ['vault_chunk_0'],
                checksum: expectedHash,
                timestamp: 123,
                minified: true,
            };
            syncStore['vault_chunk_0'] = compressed;

            const loaded = await vaultService.loadVault({ syncEnabled: true });

            expect(loaded.vault).toHaveLength(1);
            expect((loaded.vault[0] as VaultTab).id).toBe('v2-old');
            expect((loaded.vault[0] as VaultTab).url).toBe('https://old.test');
        });

        it('upgrades v2 metadata to the current version during legacy migration', async () => {
            syncStore['vault_meta'] = { version: 2, chunkCount: 0, chunkKeys: [], timestamp: 1 };

            const result = await vaultService.migrateFromLegacy({ syncEnabled: true });

            expect(result).toMatchObject({ migrated: true, itemCount: 0, from: 'none' });
            expect(syncStore['vault_meta'].version).toBeGreaterThan(2);
            expect(syncStore['vault_meta'].minified).toBe(false);
        });

        it('returns no migration when there is no legacy data', async () => {
            const result = await vaultService.migrateFromLegacy({ syncEnabled: true });
            expect(result).toEqual({ migrated: false, itemCount: 0, from: 'none' });
        });

        it('migrates legacy sync data when sync is disabled', async () => {
            const legacy = [createMockVaultItem({ id: 'legacy-sync-disabled' })];
            syncStore['vault'] = legacy;
            const disableSpy = vi.spyOn(vaultService, 'disableVaultSync').mockResolvedValue({ success: true });

            const result = await vaultService.migrateFromLegacy({ syncEnabled: false });

            expect(result).toMatchObject({ migrated: true, itemCount: 1, from: 'sync_legacy', fallbackToLocal: true });
            expect(disableSpy).toHaveBeenCalledWith(legacy);
            disableSpy.mockRestore();
        });
    });

});
