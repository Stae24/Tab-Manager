import LZString from 'lz-string';
import type {
  VaultItem,
  VaultTab,
  VaultIsland,
  VaultStorageConfig,
  VaultStorageResult,
  VaultMeta,
  MigrationResult,
  VaultLoadResult,
  CompressionTier,
  Tab,
  Island,
  MinifiedVaultWithDomains,
  UniversalId
} from '../types/index';
import { quotaService } from './quotaService';
import {
  STORAGE_VERSION,
  VAULT_CHUNK_SIZE,
  CHROME_SYNC_ITEM_MAX_BYTES,
  VAULT_QUOTA_SAFETY_MARGIN_BYTES,
  COMPRESSION_TIERS,
  VAULT_FAVICONS_KEY
} from '../constants';
import { VAULT_META_KEY, VAULT_CHUNK_PREFIX, VAULT_DIFF_KEY, VAULT_LOCAL_KEY, LEGACY_VAULT_KEY, LEGACY_VAULT_BACKUP_KEY, getVaultChunkKeys } from './storageKeys';
import { logger } from '../utils/logger';
import { defaultAppearanceSettings, mergeAppearanceSettings } from '../store/utils';
import { denormalizeStorageUrl, normalizeUrlForStorage } from '../utils/urlNormalization';
import { normalizeVaultUrl } from '../utils/vaultConnection';

const getByteLength = (str: string): number => new TextEncoder().encode(str).length;

const PER_ITEM_SAFETY_BUFFER_BYTES = 16;

/**
 * Computes the storage size of a sync storage item as Chrome measures it.
 * This is: byteLength(key) + byteLength(JSON.stringify(value))
 * JSON.stringify is used because Chrome stringifies values for storage accounting.
 */
function getStorageItemBytes(key: string, value: unknown): number {
  const keyBytes = new TextEncoder().encode(key).length;
  const serialized = JSON.stringify(value) ?? '';
  let valueBytes = new TextEncoder().encode(serialized).length;
  // Chrome's sync quota measurement HTML-escapes '<', '>', '&' and escapes
  // U+2028/U+2029. JSON.stringify leaves those characters raw.
  for (let i = 0; i < serialized.length; i += 1) {
    const code = serialized.charCodeAt(i);
    if (code === 0x3c || code === 0x3e || code === 0x26) {
      valueBytes += 5;
    } else if (code === 0x2028 || code === 0x2029) {
      valueBytes += 3;
    }
  }
  return keyBytes + valueBytes;
}

/**
 * Estimates the bytes that Chrome's getBytesInUse would report for vault data.
 * This simulates the chunking process and sums UTF-8 encoded sizes (key + value + JSON quotes).
 * Matches how Chrome actually measures quota for sync storage.
 */
function estimateBytesInUse(
  compressed: string,
  tier: CompressionTier = 'full',
  minified: boolean = false,
  domainDedup: boolean = false
): number {
  let total = 0;
  let offset = 0;
  let chunkIndex = 0;

  // Simulate chunking (same logic as createPreciseChunks)
  while (offset < compressed.length) {
    const key = `${VAULT_CHUNK_PREFIX}${chunkIndex}`;
    const maxBytes = CHROME_SYNC_ITEM_MAX_BYTES - PER_ITEM_SAFETY_BUFFER_BYTES;

    // Binary search for chunk boundary (matching createPreciseChunks)
    let low = offset;
    let high = compressed.length;
    let bestEnd = offset;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const chunk = compressed.slice(offset, mid);
      const itemBytes = getStorageItemBytes(key, chunk);

      if (itemBytes <= maxBytes) {
        bestEnd = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (bestEnd === offset) {
      bestEnd = offset + 1;
    }

    const chunk = compressed.slice(offset, bestEnd);
    total += getStorageItemBytes(key, chunk);

    offset = bestEnd;
    chunkIndex++;
  }

  // Add meta key overhead
  const chunkKeys = Array.from({ length: chunkIndex }, (_, i) => `${VAULT_CHUNK_PREFIX}${i}`);
  const meta = {
    version: STORAGE_VERSION,
    chunkCount: chunkIndex,
    chunkKeys,
    checksum: 'a'.repeat(64), // SHA-256 hex is always 64 chars
    timestamp: Date.now(),
    compressed: true,
    compressionTier: tier,
    minified,
    domainDedup
  };
  total += getStorageItemBytes(VAULT_META_KEY, meta);

  return total;
}

const KEY_MAP = {
  id: 'i', title: 't', url: 'u', favicon: 'f',
  savedAt: 's', originalId: 'o', color: 'c',
  collapsed: 'k', tabs: 'b',
  wasPinned: 'wp', wasMuted: 'wm', wasFrozen: 'wf'
} as const;

export const KEY_ORDER = ['id', 'title', 'url', 'favicon', 'savedAt', 'originalId', 'color', 'collapsed', 'tabs', 'wasPinned', 'wasMuted', 'wasFrozen'] as const;

const REVERSE_KEY_MAP: Record<string, string> = {
  i: 'id', t: 'title', u: 'url', f: 'favicon',
  s: 'savedAt', o: 'originalId', c: 'color',
  k: 'collapsed', b: 'tabs',
  wp: 'wasPinned', wm: 'wasMuted', wf: 'wasFrozen'
};

function minifyVaultTab(tab: VaultTab): unknown[] {
  const result: unknown[] = [];
  for (const key of KEY_ORDER) {
    if (key === 'tabs' || key === 'color' || key === 'collapsed') {
      result.push(null);
      continue;
    }
    const value = tab[key as keyof VaultTab];
    if (value !== undefined) {
      result.push(value);
    } else {
      result.push(null);
    }
  }
  return result;
}

function minifyVaultIsland(island: VaultIsland): unknown[] {
  const result: unknown[] = [];
  for (const key of KEY_ORDER) {
    const value = island[key as keyof VaultIsland];
    if (key === 'tabs' && Array.isArray(value)) {
      result.push((value as VaultTab[]).map(minifyVaultTab));
    } else if (value !== undefined) {
      result.push(value);
    } else {
      result.push(null);
    }
  }
  return result;
}

function minifyVaultItem(item: VaultItem): unknown[] {
  if ('tabs' in item && Array.isArray(item.tabs)) {
    return minifyVaultIsland(item as VaultIsland);
  }
  return minifyVaultTab(item as VaultTab);
}

function minifyVaultItemWithNormalizedUrls(item: VaultItem): unknown[] {
  if ('tabs' in item && Array.isArray(item.tabs)) {
    const island = item as VaultIsland;
    const result: unknown[] = [];
    for (const key of KEY_ORDER) {
      const value = island[key as keyof VaultIsland];
      if (key === 'tabs' && Array.isArray(value)) {
        result.push((value as VaultTab[]).map(tab => minifyVaultTab({ ...tab, url: normalizeUrlForStorage(tab.url) })));
      } else if (value !== undefined) {
        result.push(value);
      } else {
        result.push(null);
      }
    }
    return result;
  }
  const tab = item as VaultTab;
  const result: unknown[] = [];
  for (const key of KEY_ORDER) {
    if (key === 'tabs' || key === 'color' || key === 'collapsed') {
      result.push(null);
      continue;
    }
    const value = tab[key as keyof VaultTab];
    if (key === 'url' && typeof value === 'string') {
      result.push(normalizeUrlForStorage(value));
    } else if (value !== undefined) {
      result.push(value);
    } else {
      result.push(null);
    }
  }
  return result;
}

type MinifyResult = unknown[] | MinifiedVaultWithDomains;

function minifyVault(vault: VaultItem[]): MinifyResult {
  if (vault.length < 3) {
    return vault.map(minifyVaultItemWithNormalizedUrls);
  }

  const domainSet = new Set<string>();
  let totalUrlLength = 0;

  for (const item of vault) {
    if (isTabWithUrl(item)) {
      const { domain } = extractDomain(normalizeUrlForStorage(item.url));
      domainSet.add(domain);
      totalUrlLength += item.url.length;
    } else if ('tabs' in item && Array.isArray(item.tabs)) {
      for (const tab of item.tabs) {
        const { domain } = extractDomain(normalizeUrlForStorage(tab.url));
        domainSet.add(domain);
        totalUrlLength += tab.url.length;
      }
    }
  }

  const domains = Array.from(domainSet);
  const domainOverhead = JSON.stringify(domains).length;
  const estimatedSavings = totalUrlLength * 0.4;

  if (estimatedSavings > domainOverhead * 1.2) {
    return minifyVaultWithDomains(vault);
  }

  return vault.map(minifyVaultItemWithNormalizedUrls);
}

// Old v2 format key order - used for migrating legacy minified data
const OLD_KEY_ORDER = ['id', 'title', 'url', 'favicon', 'savedAt', 'originalId', 'color', 'collapsed', 'tabs', 'active', 'discarded', 'windowId', 'index', 'groupId', 'muted', 'pinned', 'audible'] as const;

function sanitizeVaultTab(tab: Record<string, unknown>): void {
  if (typeof tab.wasPinned !== 'boolean') tab.wasPinned = false;
  if (typeof tab.wasMuted !== 'boolean') tab.wasMuted = false;
  if (typeof tab.wasFrozen !== 'boolean') tab.wasFrozen = false;
}

function sanitizeVaultIsland(island: Record<string, unknown>): void {
  if (typeof island.collapsed !== 'boolean') island.collapsed = false;
  if (Array.isArray(island.tabs)) {
    for (const tab of island.tabs) {
      if (tab && typeof tab === 'object') {
        sanitizeVaultTab(tab as Record<string, unknown>);
      }
    }
  }
}

function expandTab(data: unknown[]): VaultItem {
  const tab: Record<string, unknown> = {};
  for (let i = 0; i < KEY_ORDER.length; i++) {
    const key = KEY_ORDER[i];
    if (key === 'tabs') continue;
    const value = data[i];
    if (value !== null && value !== undefined) {
      tab[key] = value;
    }
  }
  sanitizeVaultTab(tab);
  return tab as unknown as VaultItem;
}

function expandIsland(data: unknown[]): VaultItem {
  const island: Record<string, unknown> = {};
  for (let i = 0; i < KEY_ORDER.length; i++) {
    const key = KEY_ORDER[i];
    const value = data[i];
    if (key === 'tabs' && Array.isArray(value)) {
      island[key] = value.map((t: unknown) => expandTab(t as unknown[]));
    } else if (value !== null && value !== undefined) {
      island[key] = value;
    }
  }
  sanitizeVaultIsland(island);
  return island as unknown as VaultItem;
}

function migrateOldMinifiedTab(data: unknown[]): unknown[] {
  const migrated: unknown[] = [];
  const oldKeys = OLD_KEY_ORDER as unknown as readonly string[];
  for (let i = 0; i < KEY_ORDER.length; i++) {
    const newKey = KEY_ORDER[i];
    const oldIndex = oldKeys.indexOf(newKey);
    if (oldIndex >= 0) {
      migrated.push(data[oldIndex]);
    } else if (newKey === 'wasPinned') {
      const oldPinnedIndex = oldKeys.indexOf('pinned');
      migrated.push(data[oldPinnedIndex] ? true : null);
    } else if (newKey === 'wasMuted') {
      const oldMutedIndex = oldKeys.indexOf('muted');
      migrated.push(data[oldMutedIndex] ? true : null);
    } else if (newKey === 'wasFrozen') {
      const oldDiscardedIndex = oldKeys.indexOf('discarded');
      migrated.push(data[oldDiscardedIndex] ? true : null);
    } else {
      migrated.push(null);
    }
  }
  return migrated;
}

function expandVaultItem(data: unknown[]): VaultItem {
  // Detect and migrate old v2 minified format (17 elements) to new format (12 elements)
  if (data.length === OLD_KEY_ORDER.length) {
    data = migrateOldMinifiedTab(data);
  }

  if (Array.isArray(data[8])) {
    return expandIsland(data);
  }
  return expandTab(data);
}

function denormalizeUrlInItem(item: VaultItem): VaultItem {
  if (isTabWithUrl(item)) {
    item.url = denormalizeStorageUrl(item.url);
  } else if ('tabs' in item && Array.isArray(item.tabs)) {
    for (const tab of item.tabs) {
      tab.url = denormalizeStorageUrl(tab.url);
    }
  }
  return item;
}

function expandVault(data: unknown[]): VaultItem[] {
  return data.map((item: unknown) => expandVaultItem(item as unknown[]));
}

function expandVaultWithDenormalization(data: unknown[]): VaultItem[] {
  return data.map((item: unknown) => {
    const expanded = expandVaultItem(item as unknown[]);
    return denormalizeUrlInItem(expanded);
  });
}

function extractDomain(normalizedUrl: string): { domain: string; path: string } {
  const slashIndex = normalizedUrl.indexOf('/');
  const queryIndex = normalizedUrl.indexOf('?');
  const hashIndex = normalizedUrl.indexOf('#');

  let splitIndex = normalizedUrl.length;
  if (slashIndex !== -1) splitIndex = Math.min(splitIndex, slashIndex);
  if (queryIndex !== -1) splitIndex = Math.min(splitIndex, queryIndex);
  if (hashIndex !== -1) splitIndex = Math.min(splitIndex, hashIndex);

  const domain = normalizedUrl.slice(0, splitIndex);
  const path = normalizedUrl.slice(splitIndex);

  return { domain, path };
}

function isTabWithUrl(item: VaultItem): item is VaultTab {
  return 'url' in item && typeof item.url === 'string';
}

function collectUrlsFromVault(vault: VaultItem[]): string[] {
  const urls: string[] = [];
  for (const item of vault) {
    if (isTabWithUrl(item)) {
      urls.push(item.url);
    } else if ('tabs' in item && Array.isArray(item.tabs)) {
      for (const tab of item.tabs) {
        urls.push(tab.url);
      }
    }
  }
  return urls;
}

function minifyVaultWithDomains(vault: VaultItem[]): MinifiedVaultWithDomains {
  const domainMap = new Map<string, number>();
  const domains: string[] = [];

  const itemsWithDomainRefs = vault.map(item => {
    if (isTabWithUrl(item)) {
      const normalizedUrl = normalizeUrlForStorage(item.url);
      const { domain, path } = extractDomain(normalizedUrl);

      let domainIndex = domainMap.get(domain);
      if (domainIndex === undefined) {
        domainIndex = domains.length;
        domains.push(domain);
        domainMap.set(domain, domainIndex);
      }

      return {
        ...item,
        url: `${domainIndex}${path}`
      };
    } else {
      const island = item as VaultIsland;
      const normalizedTabs = island.tabs.map(tab => {
        const normalizedUrl = normalizeUrlForStorage(tab.url);
        const { domain, path } = extractDomain(normalizedUrl);

        let domainIndex = domainMap.get(domain);
        if (domainIndex === undefined) {
          domainIndex = domains.length;
          domains.push(domain);
          domainMap.set(domain, domainIndex);
        }

        return {
          ...tab,
          url: `${domainIndex}${path}`
        };
      });

      return {
        ...island,
        tabs: normalizedTabs
      } as VaultIsland;
    }
  });

  const items = itemsWithDomainRefs.map(item => minifyVaultItem(item as VaultItem));

  return { version: 1, domains, items };
}

function reconstructUrl(urlString: string, domains: string[]): string {
  const urlMatch = urlString.match(/^(\d+)(.*)$/);
  if (urlMatch) {
    const domainIndex = parseInt(urlMatch[1], 10);
    const path = urlMatch[2];
    if (Number.isSafeInteger(domainIndex) && domainIndex >= 0 && domainIndex < domains.length) {
      return denormalizeStorageUrl(domains[domainIndex] + path);
    }
  }
  return denormalizeStorageUrl(urlString);
}

function expandVaultWithDomains(data: MinifiedVaultWithDomains): VaultItem[] {
  const { domains, items } = data;

  return items.map(item => {
    const expanded = expandVaultItem(item);

    if (isTabWithUrl(expanded)) {
      expanded.url = reconstructUrl(String(expanded.url), domains);
    } else if ('tabs' in expanded && Array.isArray(expanded.tabs)) {
      for (const tab of expanded.tabs) {
        tab.url = reconstructUrl(String(tab.url), domains);
      }
    }

    return expanded;
  });
}

function applyCompressionTier(item: VaultItem, tier: CompressionTier): VaultItem {
  if (tier === 'full') return item;

  const stripped = JSON.parse(JSON.stringify(item)) as VaultItem;

  // Note: favicons are already stripped before syncing (stored locally only)
  // This tier only handles minimal compression (color/collapsed state)
  if (tier === 'minimal') {
    if ('color' in stripped) {
      (stripped as VaultIsland).color = 'grey';
    }
    if ('collapsed' in stripped) {
      (stripped as VaultIsland).collapsed = false;
    }
  }

  return stripped;
}

function applyCompressionTierToVault(vault: VaultItem[], tier: CompressionTier): VaultItem[] {
  return vault.map(item => applyCompressionTier(item, tier));
}

// Favicon extraction/merge helpers for local-only storage
type FaviconMap = Record<string, string>;

function extractFavicons(vault: VaultItem[]): FaviconMap {
  const favicons: FaviconMap = {};

  for (const item of vault) {
    if ('tabs' in item && Array.isArray(item.tabs)) {
      // VaultIsland
      for (const tab of item.tabs) {
        if (tab.favicon) {
          favicons[String(tab.id)] = tab.favicon;
        }
      }
    } else {
      // VaultTab
      const tab = item as VaultTab;
      if (tab.favicon) {
        favicons[String(tab.id)] = tab.favicon;
      }
    }
  }

  return favicons;
}

function stripFaviconsFromVault(vault: VaultItem[]): VaultItem[] {
  return vault.map(item => {
    if ('tabs' in item && Array.isArray(item.tabs)) {
      // VaultIsland
      const island = item as VaultIsland;
      return {
        ...island,
        tabs: island.tabs.map(tab => ({
          ...tab,
          favicon: ''
        }))
      };
    } else {
      // VaultTab
      const tab = item as VaultTab;
      return {
        ...tab,
        favicon: ''
      };
    }
  });
}

function mergeFaviconsIntoVault(vault: VaultItem[], favicons: FaviconMap): VaultItem[] {
  return vault.map(item => {
    if ('tabs' in item && Array.isArray(item.tabs)) {
      // VaultIsland
      const island = item as VaultIsland;
      return {
        ...island,
        tabs: island.tabs.map(tab => ({
          ...tab,
          favicon: favicons[String(tab.id)] || ''
        }))
      };
    } else {
      // VaultTab
      const tab = item as VaultTab;
      return {
        ...tab,
        favicon: favicons[String(tab.id)] || ''
      };
    }
  });
}

async function saveFaviconsLocally(favicons: FaviconMap): Promise<void> {
  try {
    await chrome.storage.local.set({ [VAULT_FAVICONS_KEY]: favicons });
  } catch (error) {
    logger.error('VaultService', 'Failed to save favicons to local storage:', error);
  }
}

async function loadFaviconsFromLocal(): Promise<FaviconMap> {
  try {
    const result = await chrome.storage.local.get([VAULT_FAVICONS_KEY]);
    return (result[VAULT_FAVICONS_KEY] as FaviconMap) || {};
  } catch (error) {
    logger.error('VaultService', 'Failed to load favicons from local storage:', error);
    return {};
  }
}

const VAULT_WRITE_LOCK_NAME = 'vault-write';
let vaultLockTail: Promise<void> = Promise.resolve();

async function withVaultWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const lockManager = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (lockManager && typeof lockManager.request === 'function') {
    return lockManager.request(VAULT_WRITE_LOCK_NAME, () => task());
  }

  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const previous = vaultLockTail;
  vaultLockTail = previous.then(() => current);
  await previous.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
  }
}

async function completeFallbackToLocal(
  result: VaultStorageResult,
  vault: VaultItem[]
): Promise<VaultStorageResult> {
  if (!result.success || !result.fallbackToLocal) return result;

  try {
    const stored = await chrome.storage.sync.get(['appearanceSettings']);
    const current = stored.appearanceSettings
      ? mergeAppearanceSettings(stored.appearanceSettings)
      : defaultAppearanceSettings;
    await chrome.storage.sync.set({
      appearanceSettings: { ...current, vaultSyncEnabled: false }
    });
  } catch (error) {
    logger.error('VaultService', 'Failed to save settings after fallback to local:', error);
  }

  const disableResult = await vaultService.disableVaultSync(vault);
  if (!disableResult.success) {
    return { ...result, success: false, error: disableResult.error || 'SYNC_FAILED' };
  }

  return result;
}

function generateVaultLinkId(): string {
  const uuid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `vault-${uuid}`;
}

function vaultContainsUrl(vault: VaultItem[], targetNormalizedUrl: string): boolean {
  for (const item of vault) {
    if ('tabs' in item && Array.isArray(item.tabs)) {
      if ((item as VaultIsland).tabs.some((tab) => normalizeVaultUrl(tab.url) === targetNormalizedUrl)) {
        return true;
      }
    } else if (normalizeVaultUrl((item as VaultTab).url) === targetNormalizedUrl) {
      return true;
    }
  }
  return false;
}

function removeUrlFromVault(vault: VaultItem[], targetNormalizedUrl: string): { vault: VaultItem[]; removed: number } {
  let removed = 0;
  const newVault: VaultItem[] = [];

  for (const item of vault) {
    if ('tabs' in item && Array.isArray(item.tabs)) {
      const island = item as VaultIsland;
      const filteredTabs = island.tabs.filter((tab) => {
        const matches = normalizeVaultUrl(tab.url) === targetNormalizedUrl;
        if (matches) removed += 1;
        return !matches;
      });
      newVault.push(filteredTabs.length === island.tabs.length ? item : { ...island, tabs: filteredTabs });
    } else if (normalizeVaultUrl((item as VaultTab).url) === targetNormalizedUrl) {
      removed += 1;
    } else {
      newVault.push(item);
    }
  }

  return { vault: newVault, removed };
}

function isSaveableLinkUrl(url: string): boolean {
  const trimmed = url.trim();
  return trimmed.length > 0 && !/^javascript:/i.test(trimmed);
}

async function computeChecksum(data: string): Promise<string> {
  const encoder = new TextEncoder();
  const buffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function migrateToLocalKey(): Promise<void> {
  const local = await chrome.storage.local.get([LEGACY_VAULT_KEY, LEGACY_VAULT_BACKUP_KEY, VAULT_LOCAL_KEY]);
  
  if (local[VAULT_LOCAL_KEY]) {
    const keysToRemove: string[] = [];
    if (local[LEGACY_VAULT_KEY]) keysToRemove.push(LEGACY_VAULT_KEY);
    if (local[LEGACY_VAULT_BACKUP_KEY]) keysToRemove.push(LEGACY_VAULT_BACKUP_KEY);
    if (keysToRemove.length > 0) {
      await chrome.storage.local.remove(keysToRemove);
      logger.info('VaultService', `Cleaned up legacy keys: ${keysToRemove.join(', ')}`);
    }
    return;
  }
  
  const sourceData = local[LEGACY_VAULT_KEY] || local[LEGACY_VAULT_BACKUP_KEY];
  if (sourceData) {
    await chrome.storage.local.set({ [VAULT_LOCAL_KEY]: sourceData });
    await chrome.storage.local.remove([LEGACY_VAULT_KEY, LEGACY_VAULT_BACKUP_KEY]);
    logger.info('VaultService', 'Migrated vault data to vault_local');
  }
}

async function loadFromBackup(): Promise<VaultItem[]> {
  logger.warn('VaultService', 'Attempting to load from local storage');
  await migrateToLocalKey();
  const local = await chrome.storage.local.get([VAULT_LOCAL_KEY]);
  return (local[VAULT_LOCAL_KEY] as VaultItem[]) || [];
}

async function clearAllVaultChunks(): Promise<void> {
  logger.info('VaultService', 'Clearing all vault sync chunks...');
  const allSyncData = await chrome.storage.sync.get(null);
  const vaultKeys = Object.keys(allSyncData).filter(
    key => key === VAULT_META_KEY || key.startsWith(VAULT_CHUNK_PREFIX) || key === VAULT_DIFF_KEY
  );
  if (vaultKeys.length > 0) {
    await chrome.storage.sync.remove(vaultKeys);
    logger.info('VaultService', `Removed ${vaultKeys.length} vault-related keys from sync`);
  }
}

function createPreciseChunks(
  compressed: string,
  maxBytesOverride?: number
): { chunks: string[]; keys: string[] } {
  const chunks: string[] = [];
  const keys: string[] = [];

  let offset = 0;
  let chunkIndex = 0;

  while (offset < compressed.length) {
    const key = `${VAULT_CHUNK_PREFIX}${chunkIndex}`;
    const maxBytes = (maxBytesOverride ?? CHROME_SYNC_ITEM_MAX_BYTES) - PER_ITEM_SAFETY_BUFFER_BYTES;

    let low = offset;
    let high = compressed.length;
    let bestEnd = offset;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const chunk = compressed.slice(offset, mid);
      const itemBytes = getStorageItemBytes(key, chunk);

      if (itemBytes <= maxBytes) {
        bestEnd = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (bestEnd === offset) {
      const singleCharChunk = compressed.slice(offset, offset + 1);
      const singleCharBytes = getStorageItemBytes(key, singleCharChunk);
      if (singleCharBytes > maxBytes) {
        throw new Error(`Single character at position ${offset} exceeds chunk size limit (${singleCharBytes} > ${maxBytes} bytes)`);
      }
      bestEnd = offset + 1;
    }

    const chunk = compressed.slice(offset, bestEnd);
    chunks.push(chunk);
    keys.push(key);

    offset = bestEnd;
    chunkIndex++;
  }

  return { chunks, keys };
}

async function tryCompressionTiers(
  vault: VaultItem[],
  availableBytes: number
): Promise<{ tier: CompressionTier; compressed: string; minified: boolean; domainDedup: boolean }> {
  for (const tier of COMPRESSION_TIERS) {
    const tieredVault = applyCompressionTierToVault(vault, tier);

    const minified = minifyVault(tieredVault);
    const minifiedJson = JSON.stringify(minified);
    const minifiedCompressed = LZString.compressToUTF16(minifiedJson);
    const minifiedBytes = estimateBytesInUse(minifiedCompressed, tier, true, !Array.isArray(minified) && 'domains' in minified);

    if (minifiedBytes <= availableBytes) {
      const domainDedup = !Array.isArray(minified) && 'domains' in minified;
      logger.info('VaultService', `Compression tier ${tier} with minification fits: ${minifiedBytes} <= ${availableBytes}, domainDedup: ${domainDedup}`);
      return { tier, compressed: minifiedCompressed, minified: true, domainDedup };
    }

    const regularJson = JSON.stringify(tieredVault);
    const regularCompressed = LZString.compressToUTF16(regularJson);
    const regularBytes = estimateBytesInUse(regularCompressed, tier, false, false);

    if (regularBytes <= availableBytes) {
      logger.info('VaultService', `Compression tier ${tier} without minification fits: ${regularBytes} <= ${availableBytes}`);
      return { tier, compressed: regularCompressed, minified: false, domainDedup: false };
    }
  }

  logger.debug('VaultService', `All compression tiers exhausted. Available: ${availableBytes}`);
  throw new Error('Vault too large for any compression tier');
}

function migrateLegacyVaultItem(item: unknown): VaultItem | null {
  if (!item || typeof item !== 'object') return null;

  const legacy = item as Record<string, unknown>;

  if ('tabs' in legacy && Array.isArray(legacy.tabs)) {
    const migratedTabs: VaultTab[] = [];
    for (const tab of legacy.tabs) {
      const migratedTab = migrateLegacyVaultTab(tab);
      if (migratedTab) migratedTabs.push(migratedTab);
    }

    return {
      id: legacy.id as UniversalId,
      title: String(legacy.title || ''),
      color: String(legacy.color || 'grey'),
      collapsed: Boolean(legacy.collapsed),
      tabs: migratedTabs,
      savedAt: Number(legacy.savedAt) || Date.now(),
      originalId: legacy.originalId as UniversalId ?? legacy.id as UniversalId,
    };
  }

  return migrateLegacyVaultTab(legacy);
}

function migrateLegacyVaultTab(tab: unknown): VaultTab | null {
  if (!tab || typeof tab !== 'object') return null;

  const legacy = tab as Record<string, unknown>;

  const migrated: VaultTab = {
    id: legacy.id as UniversalId,
    title: String(legacy.title || ''),
    url: String(legacy.url || ''),
    favicon: String(legacy.favicon || ''),
    savedAt: Number(legacy.savedAt) || Date.now(),
    originalId: legacy.originalId as UniversalId ?? legacy.id as UniversalId,
  };

  if (legacy.pinned) migrated.wasPinned = true;
  if (legacy.muted) migrated.wasMuted = true;
  if (legacy.discarded) migrated.wasFrozen = true;

  return migrated;
}

export const vaultService = {
  withVaultWriteLock: <T>(task: () => Promise<T>): Promise<T> => withVaultWriteLock(task),

  /**
   * Returns true when the vault fits in sync storage with any supported
   * minification/compression tier. Used as a pre-check before saving.
   */
  canFitInSync: async (vault: VaultItem[], availableBytes: number): Promise<boolean> => {
    try {
      await tryCompressionTiers(vault, availableBytes);
      return true;
    } catch {
      return false;
    }
  },

  loadVault: async (config: VaultStorageConfig): Promise<VaultLoadResult> => {
    await migrateToLocalKey();
    
    if (!config.syncEnabled) {
      const local = await chrome.storage.local.get([VAULT_LOCAL_KEY]);
      return {
        vault: (local[VAULT_LOCAL_KEY] as VaultItem[]) || [],
        timestamp: 0
      };
    }

    try {
      logger.info('VaultService', 'Loading vault from sync storage...');

      const metaResult = await chrome.storage.sync.get(VAULT_META_KEY);
      const meta = metaResult[VAULT_META_KEY] as VaultMeta | undefined;

      if (!meta) {
        logger.warn('VaultService', 'No meta found in sync storage. This is normal for first-time users. Loading from local without fallback flag.');
        return { vault: await loadFromBackup(), timestamp: 0, fallbackToLocal: false };
      }

      logger.info('VaultService', `Found meta: version=${meta.version}, chunkCount=${meta.chunkCount}, chunkKeys.length=${meta.chunkKeys?.length || 0}, minified=${meta.minified}, domainDedup=${meta.domainDedup}`);

      if (meta.version < STORAGE_VERSION) {
        logger.warn('VaultService', `Version mismatch: expected ${STORAGE_VERSION}, got ${meta.version}. Attempting to load data anyway.`);
      }

      const chunks: string[] = [];
      const chunkKeys = meta.chunkKeys || Array.from({ length: meta.chunkCount }, (_, i) => `${VAULT_CHUNK_PREFIX}${i}`);

      logger.info('VaultService', `Attempting to load ${chunkKeys.length} chunks`);
      logger.debug('VaultService', `Chunk keys to fetch: ${chunkKeys.join(', ')}`);

      const keysToFetch = [VAULT_META_KEY, ...chunkKeys];
      const syncData = await chrome.storage.sync.get(keysToFetch);

      const retrievedKeys = Object.keys(syncData);
      logger.debug('VaultService', `Retrieved ${retrievedKeys.length} items: ${retrievedKeys.join(', ')}`);

      const missingChunks = chunkKeys.filter(key => syncData[key] === undefined);
      if (missingChunks.length > 0) {
        logger.error('VaultService', `🔴 FALLBACK TRIGGERED: Missing ${missingChunks.length} chunks`);
        logger.error('VaultService', `  - chunkCount in meta: ${meta.chunkCount}`);
        logger.error('VaultService', `  - chunkKeys.length in meta: ${meta.chunkKeys?.length || 0}`);
        logger.error('VaultService', `  - Missing chunk keys: ${missingChunks.join(', ')}`);
        logger.error('VaultService', `  - Available in storage: ${retrievedKeys.filter(k => k.startsWith(VAULT_CHUNK_PREFIX)).join(', ')}`);
        return { vault: await loadFromBackup(), timestamp: meta.timestamp, fallbackToLocal: true };
      }

      for (let i = 0; i < chunkKeys.length; i++) {
        const chunk = syncData[chunkKeys[i]] as string | undefined;
        if (chunk === undefined) {
          logger.error('VaultService', `🔴 Unexpected: Chunk ${chunkKeys[i]} was not found despite passing earlier check`);
          return { vault: await loadFromBackup(), timestamp: meta.timestamp, fallbackToLocal: true };
        }
        const chunkSize = chunk.length * 2;
        logger.debug('VaultService', `Chunk ${chunkKeys[i]}: FOUND, size=${chunkSize} bytes`);
        chunks.push(chunk);
      }

      const totalCompressedSize = chunks.reduce((sum, chunk) => sum + chunk.length * 2, 0);
      logger.info('VaultService', `All ${chunks.length} chunks loaded. Total compressed size: ${totalCompressedSize} bytes`);

      const compressed = chunks.join('');
      const jsonData = LZString.decompressFromUTF16(compressed);

      if (!jsonData) {
        logger.error('VaultService', '🔴 FALLBACK TRIGGERED: Decompression failed');
        logger.error('VaultService', `  - Compressed size: ${compressed.length} chars`);
        logger.error('VaultService', `  - This indicates corrupted or incomplete data`);
        return { vault: await loadFromBackup(), timestamp: meta.timestamp, fallbackToLocal: true };
      }

      const computedChecksum = await computeChecksum(jsonData);
      if (computedChecksum !== meta.checksum) {
        logger.error('VaultService', `🔴 FALLBACK TRIGGERED: Checksum mismatch`);
        logger.error('VaultService', `  - Expected: ${meta.checksum}`);
        logger.error('VaultService', `  - Computed: ${computedChecksum}`);
        logger.error('VaultService', `  - Data may have been corrupted in transit`);
        return { vault: await loadFromBackup(), timestamp: meta.timestamp, fallbackToLocal: true };
      }

      let parsed: VaultItem[];
      try {
        const rawParsed = JSON.parse(jsonData);

        if (rawParsed && typeof rawParsed === 'object' && 'domains' in rawParsed) {
          logger.info('VaultService', 'Expanding domain-deduplicated vault data');
          parsed = expandVaultWithDomains(rawParsed as MinifiedVaultWithDomains);
        } else if (meta.minified && Array.isArray(rawParsed) && rawParsed.length > 0) {
          if (Array.isArray(rawParsed[0])) {
            logger.info('VaultService', 'Expanding minified vault data');
            parsed = expandVaultWithDenormalization(rawParsed);
          } else {
            parsed = rawParsed as VaultItem[];
          }
        } else {
          parsed = rawParsed as VaultItem[];
        }

        if (!Array.isArray(parsed)) {
          logger.error('VaultService', 'Parsed data is not an array, loading from backup');
          return { vault: await loadFromBackup(), timestamp: meta.timestamp };
        }

        const needsMigration = parsed.some((item: unknown) => {
          if (!item || typeof item !== 'object') return false;
          const i = item as Record<string, unknown>;
          return 'active' in i || 'discarded' in i || 'windowId' in i || 'index' in i || 'groupId' in i || 'audible' in i || 'pinned' in i || 'muted' in i;
        });

        if (needsMigration) {
          logger.info('VaultService', `Migrating ${parsed.length} legacy vault items to new format`);
          const migrated = parsed.map(migrateLegacyVaultItem).filter((item): item is VaultItem => item !== null);
          parsed = migrated;
        }
      } catch (parseError) {
        logger.error('VaultService', 'JSON parse failed, loading from backup:', parseError);
        return { vault: await loadFromBackup(), timestamp: meta.timestamp };
      }

      // Load favicons from local storage and merge into vault
      const favicons = await loadFaviconsFromLocal();
      const vaultWithFavicons = mergeFaviconsIntoVault(parsed, favicons);

      logger.info('VaultService', `✅ Load successful: ${vaultWithFavicons.length} items`);
      return {
        vault: vaultWithFavicons,
        timestamp: meta.timestamp
      };
    } catch (error) {
      logger.error('VaultService', 'Failed to load, using backup:', error);
      return { vault: await loadFromBackup(), timestamp: 0 };
    }
  },

  saveVault: async (
    vault: VaultItem[],
    config: VaultStorageConfig,
    lockHeld = false
  ): Promise<VaultStorageResult> => {
    if (!lockHeld) {
      return withVaultWriteLock(() => vaultService.saveVault(vault, config, true));
    }

    // Extract favicons and save them locally (never synced)
    const favicons = extractFavicons(vault);
    await saveFaviconsLocally(favicons);

    // Create stripped vault (without favicons) for syncing
    const vaultForSync = stripFaviconsFromVault(vault);

    const doSaveWithRetry = async (
      isRetryAttempt: boolean,
      availableBytes: number
    ): Promise<VaultStorageResult> => {
      const quota = await quotaService.getVaultQuota();
      const currentKeys = await getVaultChunkKeys();
      let storageData: Record<string, unknown> = {};

      try {
        if (isRetryAttempt) {
          logger.info('VaultService', '🔄 RETRY: Using stricter chunk limits');
        }

        const effectiveAvailableBytes = isRetryAttempt ? availableBytes : quota.total - VAULT_QUOTA_SAFETY_MARGIN_BYTES;

        if (!isRetryAttempt) {
          logger.debug('VaultService', `saveVault: availableBytes=${effectiveAvailableBytes}, syncEnabled=${config.syncEnabled}`);
          logger.info('VaultService', '📊 Quota state BEFORE save:');
          logger.info('VaultService', `  - Available: ${effectiveAvailableBytes} bytes (with safety margin)`);
        }

        const { tier, compressed, minified, domainDedup } = await tryCompressionTiers(vaultForSync, effectiveAvailableBytes);
        logger.debug('VaultService', `saveVault: using tier=${tier}, size=${compressed.length * 2} bytes`);
        const compressedBytes = compressed.length * 2;

        logger.info('VaultService', `Using compression tier: ${tier}, minified: ${minified}, domainDedup: ${domainDedup}, size: ${compressedBytes} bytes`);

        const minifiedData = minified
          ? minifyVault(applyCompressionTierToVault(vaultForSync, tier))
          : null;
        const checksumData = minified
          ? JSON.stringify(minifiedData)
          : JSON.stringify(applyCompressionTierToVault(vaultForSync, tier));
        const checksum = await computeChecksum(checksumData);

        // Use reduced max bytes for chunks on retry (doubled safety buffer)
        const maxBytesOverride = isRetryAttempt
          ? CHROME_SYNC_ITEM_MAX_BYTES - (PER_ITEM_SAFETY_BUFFER_BYTES * 2)
          : undefined;
        const { chunks, keys: chunkKeys } = createPreciseChunks(compressed, maxBytesOverride);

        if (isRetryAttempt) {
          logger.info('VaultService', `Retry created ${chunks.length} chunks with reduced limits`);
        } else {
          logger.info('VaultService', `Created ${chunks.length} chunks using precise byte boundaries`);
        }

        const meta: VaultMeta = {
          version: STORAGE_VERSION,
          chunkCount: chunks.length,
          chunkKeys,
          checksum,
          timestamp: Date.now(),
          compressed: true,
          compressionTier: tier,
          minified,
          domainDedup
        };

        storageData = {
          [VAULT_META_KEY]: meta
        };

        chunks.forEach((chunk, index) => {
          storageData[chunkKeys[index]] = chunk;
        });

        // Log predicted sizes before write
        const itemSizes = Object.entries(storageData).map(([key, value]) => ({
          key,
          bytes: getStorageItemBytes(key, value)
        }));
        const maxItemSize = Math.max(...itemSizes.map(i => i.bytes));
        logger.info('VaultService', `${isRetryAttempt ? 'Retry ' : ''}Max predicted per-item size: ${maxItemSize} bytes (limit: ${CHROME_SYNC_ITEM_MAX_BYTES})`);
        if (isRetryAttempt) {
          logger.debug('VaultService', 'Retry predicted item sizes:', itemSizes);
        }

        logger.info('VaultService', `Saving ${Object.keys(storageData).length} items to sync storage...`);
        await chrome.storage.sync.set(storageData);
        logger.info('VaultService', 'Save completed, verifying...');

        const verifyKeys = [VAULT_META_KEY, ...chunkKeys];
        const verifyData = await chrome.storage.sync.get(verifyKeys);

        const verifyMeta = verifyData[VAULT_META_KEY] as VaultMeta | undefined;
        if (!verifyMeta) {
          throw new Error('Meta missing after save');
        }

        const verifyChunks: string[] = [];
        for (const key of chunkKeys) {
          const chunk = verifyData[key] as string | undefined;
          if (chunk === undefined) {
            throw new Error(`Chunk ${key} missing after save`);
          }
          verifyChunks.push(chunk);
        }

        const verifyCompressed = verifyChunks.join('');
        const verifyJson = LZString.decompressFromUTF16(verifyCompressed);

        if (!verifyJson) {
          throw new Error('Decompression failed during verification');
        }

        const verifyChecksum = await computeChecksum(verifyJson);
        if (verifyChecksum !== checksum) {
          throw new Error('Checksum mismatch after save');
        }

        logger.info('VaultService', 'Verification PASSED: All chunks saved correctly');

        const oldKeys = currentKeys.filter(k => k !== VAULT_META_KEY && !chunkKeys.includes(k));
        if (oldKeys.length > 0) {
          logger.info('VaultService', `Removing ${oldKeys.length} old chunks`);
          await chrome.storage.sync.remove(oldKeys);
        }

        await chrome.storage.sync.remove(VAULT_DIFF_KEY).catch(() => { });

        await quotaService.cleanupOrphanedChunks();
        await chrome.storage.local.set({ [VAULT_LOCAL_KEY]: vault });

        const newQuota = await quotaService.getVaultQuota();

        const result: VaultStorageResult = {
          success: true,
          bytesUsed: newQuota.used,
          bytesAvailable: newQuota.available,
          warningLevel: newQuota.warningLevel
        };

        if (tier !== 'full') {
          result.compressionTier = tier;
        }

        return result;
      } catch (error) {
        logger.error('VaultService', '❌ SYNC WRITE FAILED:', error);

        const errorMessage = error instanceof Error ? error.message : String(error);
        const isQuotaError = errorMessage.includes('quota') || errorMessage.includes('too large');
        const isPerItemQuotaError = errorMessage.includes('QUOTA_BYTES_PER_ITEM') ||
                                     errorMessage.includes('kQuotaBytesPerItem');

        // Retry with stricter chunk limits on per-item quota error
        if (isPerItemQuotaError && !isRetryAttempt) {
          logger.warn('VaultService', 'Per-item quota exceeded, retrying with stricter chunk limits...');

          // Log diagnostic info
          const itemSizes = Object.entries(storageData).map(([key, value]) => ({
            key,
            bytes: getStorageItemBytes(key, value)
          }));
          const maxItemSize = Math.max(...itemSizes.map(i => i.bytes));
          logger.info('VaultService', `Max predicted per-item size before failure: ${maxItemSize} bytes (limit: ${CHROME_SYNC_ITEM_MAX_BYTES})`);
          logger.debug('VaultService', 'Predicted item sizes:', itemSizes);

          return doSaveWithRetry(true, availableBytes);
        }

        if (isQuotaError) {
          logger.error('VaultService', '🔴 FALLBACK TRIGGERED: Quota error');
        }

        await chrome.storage.local.set({ [VAULT_LOCAL_KEY]: vault }).catch((e) => {
          logger.error('VaultService', 'Failed to save to local storage:', e);
        });

        const newQuota = await quotaService.getVaultQuota();

        return {
          success: true,
          fallbackToLocal: true,
          bytesUsed: newQuota.used,
          bytesAvailable: newQuota.available,
          warningLevel: 'critical'
        };
      }
    };

    const doSave = async (): Promise<VaultStorageResult> => {
      if (!config.syncEnabled) {
        await chrome.storage.local.set({ [VAULT_LOCAL_KEY]: vault });
        return { success: true };
      }

      const quota = await quotaService.getVaultQuota();
      const availableBytes = quota.total - VAULT_QUOTA_SAFETY_MARGIN_BYTES;

      return doSaveWithRetry(false, availableBytes);
    };

    return doSave();
  },

  saveLinkToVault: async (
    url: string,
    title: string | undefined,
    config: VaultStorageConfig
  ): Promise<VaultStorageResult & { added?: boolean }> => {
    if (!isSaveableLinkUrl(url)) {
      return { success: false, error: 'SYNC_FAILED', added: false };
    }

    const trimmedUrl = url.trim();
    const normalizedUrl = normalizeVaultUrl(trimmedUrl);
    if (!normalizedUrl) {
      return { success: false, error: 'SYNC_FAILED', added: false };
    }

    return withVaultWriteLock(async () => {
      const { vault } = await vaultService.loadVault(config);
      if (vaultContainsUrl(vault, normalizedUrl)) {
        logger.info('VaultService', 'Link already in vault, skipping save');
        return { success: true, added: false };
      }

      const trimmedTitle = title?.trim();
      const vaultTab: VaultTab = {
        id: generateVaultLinkId(),
        title: trimmedTitle || trimmedUrl,
        url: trimmedUrl,
        favicon: '',
        savedAt: Date.now(),
        originalId: -1
      };

      const newVault = [...vault, vaultTab];
      const saved = await vaultService.saveVault(newVault, config, true);
      const result = await completeFallbackToLocal(saved, newVault);
      return { ...result, added: result.success };
    });
  },

  unsaveLinkFromVault: async (
    url: string,
    config: VaultStorageConfig
  ): Promise<VaultStorageResult & { removed?: number }> => {
    const trimmedUrl = url?.trim();
    if (!trimmedUrl) {
      return { success: false, error: 'SYNC_FAILED', removed: 0 };
    }

    const normalizedUrl = normalizeVaultUrl(trimmedUrl);
    if (!normalizedUrl) {
      return { success: false, error: 'SYNC_FAILED', removed: 0 };
    }

    return withVaultWriteLock(async () => {
      const { vault } = await vaultService.loadVault(config);
      const { vault: newVault, removed } = removeUrlFromVault(vault, normalizedUrl);
      if (removed === 0) {
        logger.info('VaultService', 'Link not found in vault, nothing to unsave');
        return { success: true, removed: 0 };
      }

      const saved = await vaultService.saveVault(newVault, config, true);
      const result = await completeFallbackToLocal(saved, newVault);
      return { ...result, removed: result.success ? removed : 0 };
    });
  },

  migrateFromLegacy: async (config: VaultStorageConfig): Promise<MigrationResult> => {
    try {
      const [syncData, localData] = await Promise.all([
        chrome.storage.sync.get([LEGACY_VAULT_KEY, VAULT_META_KEY]),
        chrome.storage.local.get([LEGACY_VAULT_KEY])
      ]);

      const meta = syncData[VAULT_META_KEY] as VaultMeta | undefined;

      if (meta?.version === STORAGE_VERSION) {
        return { migrated: false, itemCount: 0, from: 'none' };
      }

      if (meta?.version === 2 && config.syncEnabled) {
        logger.info('VaultService', 'Upgrading from v2 to v3 format');
        const newMeta: VaultMeta = {
          ...meta,
          version: STORAGE_VERSION,
          minified: false,
          compressionTier: 'full'
        };
        await chrome.storage.sync.set({ [VAULT_META_KEY]: newMeta });
        return { migrated: true, itemCount: 0, from: 'none' };
      }

      const syncLegacyVault = syncData[LEGACY_VAULT_KEY] as VaultItem[] | undefined;
      if (syncLegacyVault && Array.isArray(syncLegacyVault) && syncLegacyVault.length > 0) {
        if (config.syncEnabled) {
          const result = await vaultService.saveVault(syncLegacyVault, config);
          if (!result.fallbackToLocal) {
            await chrome.storage.sync.remove(LEGACY_VAULT_KEY);
            return { migrated: true, itemCount: syncLegacyVault.length, from: 'sync_legacy' };
          } else {
            await vaultService.disableVaultSync(syncLegacyVault);
            await chrome.storage.sync.remove(LEGACY_VAULT_KEY);
            return {
              migrated: true,
              itemCount: syncLegacyVault.length,
              from: 'sync_legacy',
              fallbackToLocal: true
            };
          }
        } else {
          await vaultService.disableVaultSync(syncLegacyVault);
          return {
            migrated: true,
            itemCount: syncLegacyVault.length,
            from: 'sync_legacy',
            fallbackToLocal: true
          };
        }
      }

      const localLegacyVault = localData[LEGACY_VAULT_KEY] as VaultItem[] | undefined;
      if (localLegacyVault && Array.isArray(localLegacyVault) && localLegacyVault.length > 0) {
        await chrome.storage.local.set({ [VAULT_LOCAL_KEY]: localLegacyVault });
        await chrome.storage.local.remove(LEGACY_VAULT_KEY);
        if (config.syncEnabled) {
          const result = await vaultService.saveVault(localLegacyVault, config);
          if (!result.fallbackToLocal) {
            return { migrated: true, itemCount: localLegacyVault.length, from: 'local_legacy' };
          }
          await vaultService.disableVaultSync(localLegacyVault);
          return { migrated: false, itemCount: localLegacyVault.length, from: 'local_legacy', fallbackToLocal: true };
        }
        return { migrated: true, itemCount: localLegacyVault.length, from: 'local_legacy' };
      }

      return { migrated: false, itemCount: 0, from: 'none' };
    } catch (error) {
      logger.error('VaultService', 'Migration failed:', error);
      return { migrated: false, itemCount: 0, error: String(error) };
    }
  },

  toggleSyncMode: async (
    currentVault: VaultItem[],
    enableSync: boolean
  ): Promise<VaultStorageResult> => {
    if (enableSync) {
      const result = await vaultService.saveVault(currentVault, { syncEnabled: true });

      if (result.fallbackToLocal) {
        await vaultService.disableVaultSync(currentVault);
        return result;
      }

      return result;
    } else {
      return vaultService.disableVaultSync(currentVault);
    }
  },

  disableVaultSync: async (vault: VaultItem[]): Promise<VaultStorageResult> => {
    try {
      logger.info('VaultService', 'Disabling vault sync, clearing chunks...');

      await chrome.storage.local.set({ [VAULT_LOCAL_KEY]: vault }).catch((e) => {
        logger.error('VaultService', 'Failed to save vault to local storage:', e);
        throw new Error('Local storage write failed');
      });

      const keys = await getVaultChunkKeys();
      if (keys.length > 0) {
        await chrome.storage.sync.remove(keys);
        logger.info('VaultService', `Removed ${keys.length} sync chunks`);
      }

      const quota = await quotaService.getVaultQuota();

      return {
        success: true,
        bytesUsed: quota.used,
        bytesAvailable: quota.available,
        warningLevel: 'none'
      };
    } catch (error) {
      logger.error('VaultService', 'Failed to disable sync:', error);
      return {
        success: false,
        error: 'SYNC_FAILED',
        bytesUsed: 0,
        bytesAvailable: 0
      };
    }
  },

  recoverVaultSync: async (vault: VaultItem[]): Promise<VaultStorageResult> => {
    logger.info('VaultService', 'Starting vault sync recovery...');

    await clearAllVaultChunks();

    const result = await vaultService.saveVault(vault, { syncEnabled: true });

    if (result.success && !result.fallbackToLocal) {
      logger.info('VaultService', '✅ Recovery successful');
    } else {
      logger.warn('VaultService', '🔴 Recovery failed, falling back to local');
    }

    return result;
  },

  estimateBytesInUse: (
    compressed: string,
    tier: CompressionTier = 'full',
    minified: boolean = false,
    domainDedup: boolean = false
  ): number => {
    return estimateBytesInUse(compressed, tier, minified, domainDedup);
  }
};
