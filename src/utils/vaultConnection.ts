import type { LiveItem, VaultIndicatorStyle, VaultItem } from '../types/index';
import {
  VAULT_INDICATOR_BORDER_WIDTH_DEFAULT,
  VAULT_INDICATOR_BORDER_WIDTH_MAX,
  VAULT_INDICATOR_BORDER_WIDTH_MIN,
  VAULT_INDICATOR_COLOR_DEFAULT,
} from '../constants';
import { normalizeConnectionUrl } from './urlNormalization';

const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export const isVaultIndicatorStyle = (value: unknown): value is VaultIndicatorStyle => {
  return value === 'off' || value === 'icon' || value === 'dot' || value === 'border';
};

export const isValidVaultIndicatorColor = (value: unknown): value is string => {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value);
};

export const sanitizeVaultIndicatorColor = (value: unknown): string => {
  return isValidVaultIndicatorColor(value) ? value : VAULT_INDICATOR_COLOR_DEFAULT;
};

export const isValidVaultIndicatorBorderWidth = (value: unknown): value is number => {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= VAULT_INDICATOR_BORDER_WIDTH_MIN &&
    value <= VAULT_INDICATOR_BORDER_WIDTH_MAX
  );
};

export const sanitizeVaultIndicatorBorderWidth = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return VAULT_INDICATOR_BORDER_WIDTH_DEFAULT;
  }
  const rounded = Math.round(value);
  return Math.min(VAULT_INDICATOR_BORDER_WIDTH_MAX, Math.max(VAULT_INDICATOR_BORDER_WIDTH_MIN, rounded));
};

/**
 * URL key used for vault/open-tab matching and duplicate cleanup.
 * Mirrors vault storage normalization (ignoring `www.` and tracking
 * parameters) and also ignores fragments, trailing slashes, and casing.
 */
export const normalizeVaultUrl = normalizeConnectionUrl;

const addNormalizedUrl = (urls: Set<string>, url: string | undefined) => {
  const normalized = normalizeVaultUrl(url);
  if (normalized) {
    urls.add(normalized);
  }
};

const vaultUrlIndexCache = new WeakMap<VaultItem[], ReadonlySet<string>>();
const liveUrlIndexCache = new WeakMap<LiveItem[], ReadonlySet<string>>();

const buildVaultUrlIndex = (vault: VaultItem[]): ReadonlySet<string> => {
  const urls = new Set<string>();
  for (const item of vault) {
    if ('tabs' in item) {
      for (const tab of item.tabs) {
        addNormalizedUrl(urls, tab.url);
      }
    } else {
      addNormalizedUrl(urls, item.url);
    }
  }
  return urls;
};

const buildLiveUrlIndex = (items: LiveItem[]): ReadonlySet<string> => {
  const urls = new Set<string>();
  for (const item of items) {
    if ('tabs' in item) {
      for (const tab of item.tabs) {
        addNormalizedUrl(urls, tab.url);
      }
    } else {
      addNormalizedUrl(urls, item.url);
    }
  }
  return urls;
};

/**
 * Returns a cached set of normalized vault URLs. The cache is keyed by the
 * vault array reference, so it invalidates automatically on immutable updates.
 */
export const getVaultUrlIndex = (vault: VaultItem[]): ReadonlySet<string> => {
  const cached = vaultUrlIndexCache.get(vault);
  if (cached) return cached;

  const index = buildVaultUrlIndex(vault);
  vaultUrlIndexCache.set(vault, index);
  return index;
};

/**
 * Returns a cached set of normalized live-tab URLs, keyed by the live items
 * array reference.
 */
export const getLiveUrlIndex = (items: LiveItem[]): ReadonlySet<string> => {
  const cached = liveUrlIndexCache.get(items);
  if (cached) return cached;

  const index = buildLiveUrlIndex(items);
  liveUrlIndexCache.set(items, index);
  return index;
};

export const isVaultUrlSaved = (url: string | null | undefined, vault: VaultItem[]): boolean => {
  const normalized = normalizeVaultUrl(url);
  return normalized !== '' && getVaultUrlIndex(vault).has(normalized);
};

export const isLiveUrlOpen = (url: string | null | undefined, items: LiveItem[]): boolean => {
  const normalized = normalizeVaultUrl(url);
  return normalized !== '' && getLiveUrlIndex(items).has(normalized);
};

export const hasAnyVaultUrl = (tabs: readonly { url: string }[], vault: VaultItem[]): boolean => {
  if (tabs.length === 0) return false;
  const index = getVaultUrlIndex(vault);
  return tabs.some((tab) => {
    const normalized = normalizeVaultUrl(tab.url);
    return normalized !== '' && index.has(normalized);
  });
};

export const hasAnyLiveUrl = (tabs: readonly { url: string }[], items: LiveItem[]): boolean => {
  if (tabs.length === 0) return false;
  const index = getLiveUrlIndex(items);
  return tabs.some((tab) => {
    const normalized = normalizeVaultUrl(tab.url);
    return normalized !== '' && index.has(normalized);
  });
};
