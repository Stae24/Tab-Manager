import { StateCreator } from 'zustand';
import LZString from 'lz-string';
import { VaultItem, VaultTab, VaultIsland, UniversalId, LiveItem, VaultQuotaInfo, VaultStorageResult, Island, Tab, CompressionTier, AppearanceSettings, ItemPlacement } from '../../types/index';
import { vaultService } from '../../services/vaultService';
import { quotaService } from '../../services/quotaService';
import { tabService } from '../../services/tabService';
import { settingsService } from '../../services/settingsService';
import { isIsland, parseNumericId, findItemInList, isAppearanceSettings, liveItemToVaultItem } from '../utils';
import { logger } from '../../utils/logger';
import { normalizeVaultUrl } from '../../utils/vaultConnection';
import { normalizeConnectionUrl } from '../../utils/urlNormalization';
import { VAULT_QUOTA_SAFETY_MARGIN_BYTES } from '../../constants';
import { isTransferGroup, type TransferItem, type TransferTab } from '../../utils/transferFormat';
import type { CommandRecord, TabRestoreEntry } from '../commands/types';
import { createVaultDiff } from '../commands/vaultDiff';
import { createVaultTabRestoreEntry, snapshotsForLiveItem } from '../commands/liveSnapshots';

import type { StoreState } from '../types';

async function applyRestorationHints(
  tabId: number,
  vaultTab: VaultTab,
  settings: AppearanceSettings,
  options: { includeFrozen?: boolean } = {}
): Promise<void> {
  try {
    if (settings.restorePinnedState && vaultTab.wasPinned) {
      await tabService.pinTab(tabId);
    }
    if (settings.restoreMutedState && vaultTab.wasMuted) {
      await tabService.muteTab(tabId);
    }
    if (options.includeFrozen !== false && settings.restoreFrozenState && vaultTab.wasFrozen) {
      await tabService.discardTabWhenReady(tabId);
    }
  } catch (error) {
    logger.warn('VaultSlice', `Failed to apply restoration hints for tab ${tabId}:`, error);
  }
}

async function checkQuotaBeforeVaultChange(
  candidateVault: VaultItem[],
  syncEnabled: boolean
): Promise<{ allowed: boolean; shouldSwitchToLocal: boolean }> {
  if (!syncEnabled) {
    return { allowed: true, shouldSwitchToLocal: false };
  }

  const quota = await quotaService.getVaultQuota();
  const maxBytes = quota.total - VAULT_QUOTA_SAFETY_MARGIN_BYTES;

  // Tier 1: Fast rough estimate (uncompressed JSON length as upper bound)
  const roughBytes = JSON.stringify(candidateVault).length;

  // If raw uncompressed easily fits, it'll definitely compress to fit
  if (roughBytes <= maxBytes) {
    return { allowed: true, shouldSwitchToLocal: false };
  }

  // Tier 2: Accurate check with actual compression and proper byte estimation
  const compressed = LZString.compressToUTF16(JSON.stringify(candidateVault));
  const compressedBytes = vaultService.estimateBytesInUse(compressed, 'full', false, false);

  if (compressedBytes <= maxBytes) {
    return { allowed: true, shouldSwitchToLocal: false };
  }

  // Tier 3: Try with minification + compression tiers (matches what saveVault does)
  if (typeof vaultService.canFitInSync === 'function') {
    const fits = await vaultService.canFitInSync(candidateVault, maxBytes);
    if (fits) {
      return { allowed: true, shouldSwitchToLocal: false };
    }
  }

  return { allowed: false, shouldSwitchToLocal: true };
}

async function calculateInsertionIndex(): Promise<number> {
  // Explicit restores append to the end of the live tab list. Drops from the
  // vault use their target slot through moveFromVault instead.
  const currentWindowTabs = await tabService.getCurrentWindowTabs();
  return currentWindowTabs.length;
}

interface LiveRestoreDestination {
  /** Chrome tab index for the first created tab. */
  index: number;
  /** Chrome group the restored tab must join, when it targets a live group. */
  groupId: number | null;
  /** Final Chrome tab index for a single restored tab inside that group. */
  finalIndex: number | null;
}

const countLiveTabs = (islands: LiveItem[]): number =>
  islands.reduce((total, item) => total + (isIsland(item) ? item.tabs.length : 1), 0);

/** Translate a list slot (root position or group tab index) into a Chrome tab index. */
function resolveLiveRestoreDestination(islands: LiveItem[], placement?: ItemPlacement): LiveRestoreDestination {
  const total = countLiveTabs(islands);
  if (!placement) return { index: total, groupId: null, finalIndex: null };
  if (placement.containerId === 'root') {
    const rootIndex = Math.max(0, Math.min(placement.index, islands.length));
    let offset = 0;
    for (let i = 0; i < rootIndex; i += 1) {
      const item = islands[i];
      if (!item) continue;
      offset += isIsland(item) ? item.tabs.length : 1;
    }
    return { index: offset, groupId: null, finalIndex: null };
  }
  let offset = 0;
  for (const item of islands) {
    if (!item) continue;
    if (isIsland(item)) {
      if (String(item.id) === String(placement.containerId)) {
        const tabIndex = Math.max(0, Math.min(placement.index, item.tabs.length));
        const candidateGroupId = item.tabs[0]?.groupId ?? parseNumericId(item.id);
        const groupId = typeof candidateGroupId === 'number' && candidateGroupId > 0 ? candidateGroupId : null;
        return { index: offset + tabIndex, groupId, finalIndex: offset + tabIndex };
      }
      offset += item.tabs.length;
    } else {
      offset += 1;
    }
  }
  return { index: total, groupId: null, finalIndex: null };
}

/** Insert a vault item at a root or group slot; invalid group slots fall back to the root end. */
function insertVaultItemAtPlacement(
  vault: VaultItem[],
  item: VaultItem,
  placement?: ItemPlacement
): VaultItem[] {
  if (!placement) return [...vault, item];
  const cloned: VaultItem[] = vault.map((entry) => {
    if (entry && 'tabs' in entry && Array.isArray(entry.tabs)) {
      return { ...entry, tabs: [...entry.tabs] };
    }
    return entry;
  });
  if (placement.containerId === 'root') {
    const index = Math.max(0, Math.min(placement.index, cloned.length));
    cloned.splice(index, 0, item);
    return cloned;
  }
  if ('tabs' in item && Array.isArray(item.tabs)) return [...cloned, item];
  const groupIndex = cloned.findIndex((entry) => String(entry.id) === String(placement.containerId));
  const group = groupIndex === -1 ? undefined : cloned[groupIndex];
  if (!group || !('tabs' in group) || !Array.isArray(group.tabs)) return [...cloned, item];
  const tabs = [...group.tabs];
  const index = Math.max(0, Math.min(placement.index, tabs.length));
  tabs.splice(index, 0, item as VaultTab);
  cloned[groupIndex] = { ...group, tabs };
  return cloned;
}

interface RestoredTabsResult {
  entries: TabRestoreEntry[];
  newIds: number[];
  frozenTabIds: number[];
}

const emptyRestoreResult = (): RestoredTabsResult => ({ entries: [], newIds: [], frozenTabIds: [] });

const vaultGroupDescriptor = (vaultIsland: VaultIsland) => ({
  key: String(vaultIsland.id),
  title: vaultIsland.title || '',
  color: vaultIsland.color || 'grey',
  collapsed: vaultIsland.collapsed === true,
});

async function createLiveTabsForVaultIsland(
  vaultIsland: VaultIsland,
  destinationIndex: number,
  settings: AppearanceSettings
): Promise<RestoredTabsResult> {
  const result = emptyRestoreResult();
  const groupDescriptor = vaultGroupDescriptor(vaultIsland);
  for (const t of vaultIsland.tabs) {
    const nt = await tabService.createTab({ url: t.url, active: false, index: destinationIndex + result.newIds.length });
    if (!nt.id) continue;
    result.newIds.push(nt.id);
    result.entries.push(createVaultTabRestoreEntry(t, groupDescriptor, nt.id));
    if (settings.restoreFrozenState && t.wasFrozen) {
      result.frozenTabIds.push(nt.id);
    }
    await applyRestorationHints(nt.id, t, settings, { includeFrozen: false });
  }
  return result;
}

async function finishVaultIslandRestore(vaultIsland: VaultIsland, result: RestoredTabsResult): Promise<void> {
  if (result.newIds.length > 0) {
    await tabService.createIsland(result.newIds, vaultIsland.title, vaultIsland.color as chrome.tabGroups.Color);
  }
  if (result.frozenTabIds.length > 0) {
    await Promise.all(result.frozenTabIds.map((tabId) => tabService.discardTabWhenReady(tabId)));
  }
}

async function createLiveTabForVaultTab(
  vaultTab: VaultTab,
  destination: LiveRestoreDestination,
  settings: AppearanceSettings
): Promise<RestoredTabsResult> {
  const result = emptyRestoreResult();
  const nt = await tabService.createTab({ url: vaultTab.url, active: false, index: destination.index });
  if (!nt.id) return result;
  result.newIds.push(nt.id);
  await applyRestorationHints(nt.id, vaultTab, settings);
  result.entries.push(createVaultTabRestoreEntry(vaultTab, null, nt.id));
  const willPin = Boolean(settings.restorePinnedState && vaultTab.wasPinned);
  if (destination.groupId !== null && !willPin) {
    try {
      await tabService.groupTab(nt.id, destination.groupId);
      if (destination.finalIndex !== null) {
        const grouped = await tabService.getTab(nt.id);
        if (grouped.index !== destination.finalIndex) {
          await tabService.moveTab(nt.id, destination.finalIndex, grouped.windowId);
        }
      }
    } catch (error) {
      logger.warn('VaultSlice', `Could not place restored tab ${nt.id} in live group ${destination.groupId}:`, error);
    }
  }
  return result;
}

async function checkQuotaBeforeSave(
  item: LiveItem,
  currentVault: VaultItem[],
  syncEnabled: boolean
): Promise<{ allowed: boolean; shouldSwitchToLocal: boolean }> {
  const testVault = [...currentVault, { ...item, savedAt: Date.now(), originalId: item.id } as VaultItem];
  return checkQuotaBeforeVaultChange(testVault, syncEnabled);
}

export interface VaultImportResult {
  success: boolean;
  addedGroups: number;
  addedTabs: number;
  skippedDuplicates: number;
  error?: string;
}

export interface VaultReplaceResult {
  success: boolean;
  replacedGroups: number;
  replacedTabs: number;
  error?: string;
}

let vaultImportSequence = 0;

function createVaultImportId(kind: 'group' | 'tab'): string {
  vaultImportSequence += 1;
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${vaultImportSequence.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `vault-transfer-${kind}-${random}`;
}

function toImportedVaultTab(tab: TransferTab, savedAt: number, includeFrozen: boolean): VaultTab {
  const vaultTab: VaultTab = {
    id: createVaultImportId('tab'),
    title: tab.title,
    url: tab.url,
    favicon: '',
    savedAt,
    originalId: -1
  };

  if (tab.pinned) vaultTab.wasPinned = true;
  if (tab.muted) vaultTab.wasMuted = true;
  if (includeFrozen && tab.discarded) vaultTab.wasFrozen = true;

  return vaultTab;
}

interface BuiltImportedVaultItems {
  items: VaultItem[];
  addedGroups: number;
  addedTabs: number;
  skippedDuplicates: number;
}

function buildImportedVaultItems(
  items: TransferItem[],
  existingUrls: Set<string>,
  skipExisting: boolean,
  savedAt: number,
  includeFrozen: boolean
): BuiltImportedVaultItems {
  const importedItems: VaultItem[] = [];
  let addedGroups = 0;
  let addedTabs = 0;
  let skippedDuplicates = 0;

  for (const item of items) {
    if (isTransferGroup(item)) {
      const importedTabs: VaultTab[] = [];

      for (const tab of item.tabs) {
        const key = normalizeConnectionUrl(tab.url);
        if (skipExisting && key && existingUrls.has(key)) {
          skippedDuplicates += 1;
          continue;
        }

        if (skipExisting && key) {
          existingUrls.add(key);
        }

        importedTabs.push(toImportedVaultTab(tab, savedAt, includeFrozen));
      }

      if (item.tabs.length > 0 && importedTabs.length === 0) {
        continue;
      }

      const importedGroup: VaultIsland = {
        id: createVaultImportId('group'),
        title: item.title,
        color: item.color,
        collapsed: item.collapsed === true,
        tabs: importedTabs,
        savedAt,
        originalId: -1
      };

      importedItems.push(importedGroup);
      addedGroups += 1;
      addedTabs += importedTabs.length;
      continue;
    }

    const key = normalizeConnectionUrl(item.url);
    if (skipExisting && key && existingUrls.has(key)) {
      skippedDuplicates += 1;
      continue;
    }

    if (skipExisting && key) {
      existingUrls.add(key);
    }

    importedItems.push(toImportedVaultTab(item, savedAt, includeFrozen));
    addedTabs += 1;
  }

  return { items: importedItems, addedGroups, addedTabs, skippedDuplicates };
}

export interface VaultSlice {
  vault: VaultItem[];
  vaultQuota: VaultQuotaInfo | null;
  quotaExceededPending: VaultStorageResult | null;
  lastVaultTimestamp: number;
  effectiveSyncEnabled: boolean;
  syncRecovered: boolean;
  compressionTier: CompressionTier;
  showCompressionWarning: boolean;
  showSyncDisabledWarning: boolean;

  moveToVault: (id: UniversalId, placement?: ItemPlacement) => Promise<void>;
  saveToVault: (item: LiveItem) => Promise<void>;
  importToVault: (items: TransferItem[], options?: { skipExisting?: boolean }) => Promise<VaultImportResult>;
  replaceVault: (items: TransferItem[]) => Promise<VaultReplaceResult>;
  restoreFromVault: (id: UniversalId) => Promise<void>;
  moveFromVault: (id: UniversalId, placement?: ItemPlacement) => Promise<void>;
  removeFromVault: (id: UniversalId) => Promise<void>;
  unsaveVaultTabsByUrl: (url: string) => Promise<void>;
  createVaultGroup: () => Promise<void>;
  reorderVault: (newVault: VaultItem[]) => Promise<void>;
  toggleVaultGroupCollapse: (id: UniversalId) => Promise<void>;
  sortVaultGroupsToTop: () => Promise<void>;
  deleteVaultDuplicates: () => Promise<void>;
  deleteEmptyVaultGroups: () => Promise<void>;
  refreshVaultQuota: () => Promise<void>;
  clearQuotaExceeded: () => void;
  setVaultSyncEnabled: (enabled: boolean) => Promise<VaultStorageResult>;
  clearSyncRecovered: () => void;
  dismissCompressionWarning: () => void;
  dismissSyncDisabledWarning: () => void;
  toggleVaultTabHint: (id: UniversalId, hint: 'wasPinned' | 'wasMuted' | 'wasFrozen') => Promise<void>;
  clearVaultFrozenState: () => Promise<void>;

  persistVault: (vault: VaultItem[], syncEnabled: boolean, previousVault?: VaultItem[], lockHeld?: boolean) => Promise<VaultStorageResult>;
}

interface VaultHistoryMeta {
  label: string;
  notable?: boolean;
}

const VAULT_HISTORY_LABELS: Partial<Record<keyof VaultSlice, VaultHistoryMeta>> = {
  saveToVault: { label: 'Save to vault' },
  importToVault: { label: 'Import to vault', notable: true },
  replaceVault: { label: 'Replace vault', notable: true },
  removeFromVault: { label: 'Remove from vault', notable: true },
  unsaveVaultTabsByUrl: { label: 'Unsave tabs from vault', notable: true },
  createVaultGroup: { label: 'Create vault group' },
  reorderVault: { label: 'Reorder vault' },
  toggleVaultGroupCollapse: { label: 'Collapse vault group' },
  sortVaultGroupsToTop: { label: 'Sort vault groups' },
  deleteVaultDuplicates: { label: 'Delete duplicate vault tabs', notable: true },
  deleteEmptyVaultGroups: { label: 'Delete empty vault groups', notable: true },
  toggleVaultTabHint: { label: 'Toggle vault tab state' },
  clearVaultFrozenState: { label: 'Clear frozen state', notable: true },
};

let vaultHistoryDepth = 0;

function wrapVaultSliceWithHistory(slice: VaultSlice, get: () => StoreState): VaultSlice {
  const wrapped: Record<string, unknown> = { ...slice };
  (Object.keys(VAULT_HISTORY_LABELS) as (keyof VaultSlice)[]).forEach((key) => {
    const meta = VAULT_HISTORY_LABELS[key];
    const original = slice[key] as unknown;
    if (!meta || typeof original !== 'function') return;
    const originalFn = original as unknown as (...args: unknown[]) => Promise<unknown>;
    wrapped[String(key)] = async (...args: unknown[]) => {
      if (vaultHistoryDepth > 0) {
        return originalFn.apply(slice, args);
      }
      const before = get().vault;
      vaultHistoryDepth += 1;
      try {
        const result = await originalFn.apply(slice, args);
        const after = get().vault;
        if (after !== before) {
          const diff = createVaultDiff(before, after);
          if (diff) {
            get().recordHistory(
              { type: 'vault-diff', payload: diff },
              meta.label,
              { notable: meta.notable === true }
            );
          }
        }
        return result;
      } finally {
        vaultHistoryDepth -= 1;
      }
    };
  });
  return wrapped as unknown as VaultSlice;
}

export const createVaultSlice: StateCreator<StoreState, [], [], VaultSlice> = (set, get) => {
  const slice: VaultSlice = {
  vault: [],
  vaultQuota: null,
  quotaExceededPending: null,
  lastVaultTimestamp: 0,
  effectiveSyncEnabled: true,
  syncRecovered: false,
  compressionTier: 'full',
  showCompressionWarning: false,
  showSyncDisabledWarning: false,

  clearSyncRecovered: () => set({ syncRecovered: false }),

  dismissCompressionWarning: () => set({ showCompressionWarning: false }),

  dismissSyncDisabledWarning: () => set({ showSyncDisabledWarning: false }),

  persistVault: async (vault: VaultItem[], syncEnabled: boolean, previousVault?: VaultItem[], lockHeld = false): Promise<VaultStorageResult> => {
    const capturedPreviousVault = previousVault ?? get().vault;
    const { effectiveSyncEnabled } = get();

    logger.info('VaultSlice', 'persistVault called:', {
      syncEnabledParam: syncEnabled,
      effectiveSyncEnabled,
      vaultItemCount: vault.length
    });

    const result = lockHeld
      ? await vaultService.saveVault(vault, { syncEnabled: effectiveSyncEnabled }, true)
      : await vaultService.saveVault(vault, { syncEnabled: effectiveSyncEnabled });

    if (!result.success) {
      set({ vault: capturedPreviousVault });
      logger.error('VaultSlice', 'Persistence failed:', result.error);
    }

    if (result.success) {
      if (result.compressionTier && result.compressionTier !== 'full') {
        logger.info('VaultSlice', `Compression tier used: ${result.compressionTier}`);
        set({
          compressionTier: result.compressionTier,
          showCompressionWarning: true
        });
      } else {
        set({ compressionTier: 'full', showCompressionWarning: false });
      }
    }

    if (result.fallbackToLocal) {
      const { appearanceSettings } = get();
      logger.warn('VaultSlice', 'Auto-disabling vault sync due to size limits');

      const updated = { ...appearanceSettings, vaultSyncEnabled: false };
      set({ appearanceSettings: updated, effectiveSyncEnabled: false, showSyncDisabledWarning: true });
      try {
        await settingsService.saveSettings({ appearanceSettings: updated });
      } catch (error) {
        logger.error('VaultSlice', 'Failed to save settings after fallback to local:', error);
        const freshSettings = await settingsService.loadSettings();
        if (freshSettings.appearanceSettings && isAppearanceSettings(freshSettings.appearanceSettings)) {
          set({ appearanceSettings: freshSettings.appearanceSettings });
        }
      }

      const disableResult = await vaultService.disableVaultSync(vault);
      if (!disableResult.success) {
        return { success: false, error: disableResult.error || 'SYNC_FAILED' };
      }

      try {
        const newQuota = await quotaService.getVaultQuota();
        set({ vaultQuota: newQuota, lastVaultTimestamp: Date.now() });
      } catch (error) {
        logger.warn('VaultSlice', 'persistVault: Failed to refresh vault quota after fallback to local:', error);
        set({ lastVaultTimestamp: Date.now() });
      }
      return result;
    }

    try {
      const newQuota = await quotaService.getVaultQuota();
      set({ vaultQuota: newQuota, lastVaultTimestamp: Date.now() });
    } catch (error) {
      logger.warn('VaultSlice', 'persistVault: Failed to refresh vault quota after save:', error);
      set({ lastVaultTimestamp: Date.now() });
    }

    if (!result.success && result.error === 'QUOTA_EXCEEDED') {
      set({ quotaExceededPending: result });
    }
    return result;
  },

  refreshVaultQuota: async () => {
    const quota = await quotaService.getVaultQuota();
    set({ vaultQuota: quota });
  },

  clearQuotaExceeded: () => set({ quotaExceededPending: null }),

  setVaultSyncEnabled: async (enabled: boolean) => {
    const { vault, appearanceSettings } = get();
    const result = await vaultService.toggleSyncMode(vault, enabled);

    if (result.success) {
      const updated = { ...appearanceSettings, vaultSyncEnabled: enabled };
      set({ appearanceSettings: updated, effectiveSyncEnabled: enabled });
      try {
        await settingsService.saveSettings({ appearanceSettings: updated });
      } catch (error) {
        logger.error('VaultSlice', 'Failed to save settings after toggling sync:', error);
        const freshSettings = await settingsService.loadSettings();
        if (freshSettings.appearanceSettings && isAppearanceSettings(freshSettings.appearanceSettings)) {
          set({ appearanceSettings: freshSettings.appearanceSettings });
        }
      }
      const quota = await quotaService.getVaultQuota();
      set({ vaultQuota: quota });
    } else if (result.fallbackToLocal) {
      const updated = { ...appearanceSettings, vaultSyncEnabled: false };
      set({ appearanceSettings: updated, effectiveSyncEnabled: false });
      try {
        await settingsService.saveSettings({ appearanceSettings: updated });
      } catch (error) {
        logger.error('VaultSlice', 'Failed to save settings after fallback to local:', error);
        const freshSettings = await settingsService.loadSettings();
        if (freshSettings.appearanceSettings && isAppearanceSettings(freshSettings.appearanceSettings)) {
          set({ appearanceSettings: freshSettings.appearanceSettings });
        }
      }
      const quota = await quotaService.getVaultQuota();
      set({ vaultQuota: { ...quota, warningLevel: 'none' as const } });
    }

    return result;
  },

  moveToVault: async (id, placement) => {
    const { islands, vault, appearanceSettings, persistVault } = get();
    const beforeVault = vault;

    const originalIslands = islands;

    const found = findItemInList(islands, id);
    if (!found || !found.item) {
      logger.warn('VaultSlice', `moveToVault: Item ${id} not found in islands`);
      return;
    }
    const item = found.item;
    const isGroup = isIsland(item);
    const tabCount = isGroup ? (item.tabs?.length || 0) : 1;

    logger.info('VaultSlice', `moveToVault: Moving ${isGroup ? 'group' : 'tab'} (${tabCount} tabs) to vault. ID: ${item.id}`);
    logger.info('VaultSlice', `moveToVault: Current vault has ${vault.length} items, syncEnabled=${appearanceSettings.vaultSyncEnabled}`);

    const { effectiveSyncEnabled } = get();
    const quotaCheck = await checkQuotaBeforeSave(item, vault, effectiveSyncEnabled);
    if (!quotaCheck.allowed) {
      if (quotaCheck.shouldSwitchToLocal && appearanceSettings.vaultSyncEnabled) {
        logger.info('VaultSlice', 'moveToVault: Auto-switching to local storage due to quota');
        const updated = { ...appearanceSettings, vaultSyncEnabled: false };
        set({ appearanceSettings: updated, effectiveSyncEnabled: false, showSyncDisabledWarning: true });
        try {
          await settingsService.saveSettings({ appearanceSettings: updated });
        } catch (error) {
          logger.error('VaultSlice', 'Failed to save settings after auto-switch to local:', error);
          const freshSettings = await settingsService.loadSettings();
          if (freshSettings.appearanceSettings && isAppearanceSettings(freshSettings.appearanceSettings)) {
            set({ appearanceSettings: freshSettings.appearanceSettings });
          }
        }
        set({ vaultQuota: { ...(await quotaService.getVaultQuota()), warningLevel: 'none' as const } });
      } else {
        logger.warn('VaultSlice', 'moveToVault: Quota exceeded, cannot move to vault');
        return;
      }
    }

    let newIslands = islands;
    if (found.containerId === 'root') {
      newIslands = islands.filter((i: LiveItem) => String(i.id) !== String(item.id));
    } else {
      newIslands = islands.map((i: LiveItem) => {
        if (String(i.id) === String(found.containerId) && 'tabs' in i) {
          const group = i as Island;
          const newTabs = (group.tabs || []).filter((t: Tab) => String(t.id) !== String(item.id));
          return { ...group, tabs: newTabs };
        }
        return i;
      });
    }
    set({ islands: newIslands });
    logger.info('VaultSlice', 'moveToVault: Updated islands state');

    const timestamp = Date.now();
    const vaultItem = liveItemToVaultItem(item, timestamp, appearanceSettings.restoreFrozenState);

    const newVault = insertVaultItemAtPlacement(vault, vaultItem, placement);
    set({ vault: newVault });
    logger.info('VaultSlice', `moveToVault: Updated vault state, now has ${newVault.length} items`);

    const { appearanceSettings: freshSettings, effectiveSyncEnabled: freshEffective } = get();
    logger.info('VaultSlice', `moveToVault: Calling persistVault with syncEnabled=${freshSettings.vaultSyncEnabled} effectiveSyncEnabled=${freshEffective}`);

    const result = await persistVault(newVault, freshSettings.vaultSyncEnabled, vault);

    if (result.success) {
      logger.info('VaultSlice', 'moveToVault: Persistence successful, closing tabs');
      let closed = false;
      try {
        if (isIsland(item)) {
          const tabIds = (item.tabs || []).map((t: Tab) => parseNumericId(t.id)).filter((id): id is number => id !== null);
          if (tabIds.length > 0) {
            await tabService.closeTabs(tabIds);
            closed = true;
          }
        } else {
          const numericId = parseNumericId(item.id);
          if (numericId !== null) {
            await tabService.closeTab(numericId);
            closed = true;
          }
        }
      } catch (error) {
        logger.error('VaultSlice', 'moveToVault: Failed to close moved tabs after saving:', error);
      }

      const steps: CommandRecord[] = [];
      const vaultDiff = createVaultDiff(beforeVault, newVault);
      if (vaultDiff) {
        steps.push({ type: 'vault-diff', payload: vaultDiff });
      }
      const closedEntries = closed ? snapshotsForLiveItem(item, null) : [];
      if (closedEntries.length > 0) {
        steps.push({ type: 'close-tabs', payload: { tabs: closedEntries } });
      }
      if (steps.length > 0) {
        const command: CommandRecord = steps.length === 1 ? steps[0] : { type: 'batch', payload: { steps } };
        get().recordHistory(command, isIsland(item) ? 'Move group to vault' : 'Move tab to vault', { notable: true });
      }

      logger.info('VaultSlice', 'moveToVault: Complete');
    } else {
      logger.error('VaultSlice', `moveToVault: Persistence FAILED with error ${result.error}. Vault was rolled back.`);
      set({ islands: originalIslands });
    }
  },

  saveToVault: async (item) => {
    const { vault, appearanceSettings, persistVault, effectiveSyncEnabled } = get();
    const previousVault = vault;

    const quotaCheck = await checkQuotaBeforeSave(item, vault, effectiveSyncEnabled);
    if (!quotaCheck.allowed) {
      if (quotaCheck.shouldSwitchToLocal && appearanceSettings.vaultSyncEnabled) {
        logger.info('VaultSlice', 'saveToVault: Auto-switching to local storage due to quota');
        const updated = { ...appearanceSettings, vaultSyncEnabled: false };
        set({ appearanceSettings: updated, effectiveSyncEnabled: false, showSyncDisabledWarning: true });
        try {
          await settingsService.saveSettings({ appearanceSettings: updated });
        } catch (error) {
          logger.error('VaultSlice', 'Failed to save settings after auto-switch to local:', error);
          const freshSettings = await settingsService.loadSettings();
          if (freshSettings.appearanceSettings && isAppearanceSettings(freshSettings.appearanceSettings)) {
            set({ appearanceSettings: freshSettings.appearanceSettings });
          }
        }
        set({ vaultQuota: { ...(await quotaService.getVaultQuota()), warningLevel: 'none' as const } });
      } else {
        logger.warn('VaultSlice', 'saveToVault: Quota exceeded, cannot save to vault');
        return;
      }
    }

    const timestamp = Date.now();
    const vaultItem = liveItemToVaultItem(item, timestamp, appearanceSettings.restoreFrozenState);

    const newVault = [...vault, vaultItem];
    set({ vault: newVault });

    const { appearanceSettings: freshSettings, effectiveSyncEnabled: freshEffective } = get();
    logger.info('VaultSlice', `saveToVault: Calling persistVault with syncEnabled=${freshSettings.vaultSyncEnabled} effectiveSyncEnabled=${freshEffective}`);
    const result = await persistVault(newVault, freshSettings.vaultSyncEnabled, previousVault);
    if (!result.success) {
      logger.error('VaultSlice', `saveToVault: persistVault failed with error ${result.error}. Rolling back.`);
      set({ vault: previousVault });
    }
  },

  importToVault: async (items, options = {}) => {
    const skipExisting = options.skipExisting === true;
    const { vault, appearanceSettings, persistVault, effectiveSyncEnabled } = get();
    const previousVault = vault;
    const savedAt = Date.now();
    const existingUrls = new Set<string>();

    if (skipExisting) {
      const addExistingUrl = (url: string) => {
        const key = normalizeConnectionUrl(url);
        if (key) existingUrls.add(key);
      };

      for (const item of vault) {
        if ('tabs' in item && Array.isArray(item.tabs)) {
          item.tabs.forEach((tab) => addExistingUrl(tab.url));
        } else {
          addExistingUrl((item as VaultTab).url);
        }
      }
    }

    const {
      items: importedItems,
      addedGroups,
      addedTabs,
      skippedDuplicates
    } = buildImportedVaultItems(
      items,
      existingUrls,
      skipExisting,
      savedAt,
      appearanceSettings.restoreFrozenState
    );

    if (importedItems.length === 0) {
      return { success: true, addedGroups: 0, addedTabs: 0, skippedDuplicates };
    }

    const newVault = [...vault, ...importedItems];
    const quotaCheck = await checkQuotaBeforeVaultChange(newVault, effectiveSyncEnabled);

    if (!quotaCheck.allowed) {
      if (appearanceSettings.vaultSyncEnabled) {
        logger.info('VaultSlice', 'importToVault: Auto-switching to local storage due to quota');
        const updated = { ...appearanceSettings, vaultSyncEnabled: false };
        set({ appearanceSettings: updated, effectiveSyncEnabled: false, showSyncDisabledWarning: true });

        try {
          await settingsService.saveSettings({ appearanceSettings: updated });
        } catch (error) {
          logger.error('VaultSlice', 'Failed to save settings after auto-switch to local:', error);
          const freshSettings = await settingsService.loadSettings();
          if (freshSettings.appearanceSettings && isAppearanceSettings(freshSettings.appearanceSettings)) {
            set({ appearanceSettings: freshSettings.appearanceSettings });
          }
        }

        const disableResult = await vaultService.disableVaultSync(newVault);
        if (!disableResult.success) {
          return {
            success: false,
            addedGroups: 0,
            addedTabs: 0,
            skippedDuplicates,
            error: disableResult.error || 'SYNC_FAILED'
          };
        }

        set({ vaultQuota: { ...(await quotaService.getVaultQuota()), warningLevel: 'none' as const } });
      } else {
        logger.warn('VaultSlice', 'importToVault: Quota exceeded, cannot import into vault');
        return {
          success: false,
          addedGroups: 0,
          addedTabs: 0,
          skippedDuplicates,
          error: 'QUOTA_EXCEEDED'
        };
      }
    }

    set({ vault: newVault });
    const { appearanceSettings: freshSettings } = get();
    const result = await persistVault(newVault, freshSettings.vaultSyncEnabled, previousVault);

    if (!result.success) {
      logger.error('VaultSlice', `importToVault: Persistence failed with error ${result.error}. Rolled back.`);
      return {
        success: false,
        addedGroups: 0,
        addedTabs: 0,
        skippedDuplicates,
        error: result.error || 'SYNC_FAILED'
      };
    }

    logger.info('VaultSlice', `importToVault: Added ${addedGroups} groups and ${addedTabs} tabs`);
    return { success: true, addedGroups, addedTabs, skippedDuplicates };
  },

  replaceVault: async (items) => {
    const { vault, appearanceSettings, persistVault, effectiveSyncEnabled } = get();
    const previousVault = vault;
    const savedAt = Date.now();

    const restorePreviousVault = async () => {
      set({ vault: previousVault });
      try {
        const restoreSyncEnabled = get().effectiveSyncEnabled;
        if (!restoreSyncEnabled) {
          await vaultService.disableVaultSync(previousVault);
          return;
        }
        const restoreResult = await vaultService.saveVault(previousVault, { syncEnabled: true });
        if (!restoreResult?.success || restoreResult.fallbackToLocal) {
          await vaultService.disableVaultSync(previousVault);
        }
      } catch (error) {
        logger.error('VaultSlice', 'replaceVault: Failed to restore the previous vault in storage:', error);
        try {
          await vaultService.disableVaultSync(previousVault);
        } catch (fallbackError) {
          logger.error('VaultSlice', 'replaceVault: Local fallback restore failed:', fallbackError);
        }
      }
    };
    const {
      items: newVault,
      addedGroups: replacedGroups,
      addedTabs: replacedTabs
    } = buildImportedVaultItems(
      items,
      new Set<string>(),
      false,
      savedAt,
      appearanceSettings.restoreFrozenState
    );

    if (newVault.length === 0) {
      logger.warn('VaultSlice', 'replaceVault: Refusing to replace the vault with an empty import');
      return { success: false, replacedGroups: 0, replacedTabs: 0, error: 'EMPTY_IMPORT' };
    }

    const quotaCheck = await checkQuotaBeforeVaultChange(newVault, effectiveSyncEnabled);

    if (!quotaCheck.allowed) {
      if (appearanceSettings.vaultSyncEnabled) {
        logger.info('VaultSlice', 'replaceVault: Auto-switching to local storage due to quota');
        const updated = { ...appearanceSettings, vaultSyncEnabled: false };
        set({ appearanceSettings: updated, effectiveSyncEnabled: false, showSyncDisabledWarning: true });

        try {
          await settingsService.saveSettings({ appearanceSettings: updated });
        } catch (error) {
          logger.error('VaultSlice', 'Failed to save settings after auto-switch to local:', error);
          const freshSettings = await settingsService.loadSettings();
          if (freshSettings.appearanceSettings && isAppearanceSettings(freshSettings.appearanceSettings)) {
            set({ appearanceSettings: freshSettings.appearanceSettings });
          }
        }

        const disableResult = await vaultService.disableVaultSync(newVault);
        if (!disableResult.success) {
          return {
            success: false,
            replacedGroups: 0,
            replacedTabs: 0,
            error: disableResult.error || 'SYNC_FAILED'
          };
        }

        try {
          set({ vaultQuota: { ...(await quotaService.getVaultQuota()), warningLevel: 'none' as const } });
        } catch (error) {
          logger.warn('VaultSlice', 'replaceVault: Failed to refresh vault quota after switching to local:', error);
        }
      } else {
        logger.warn('VaultSlice', 'replaceVault: Quota exceeded, cannot replace the vault');
        return { success: false, replacedGroups: 0, replacedTabs: 0, error: 'QUOTA_EXCEEDED' };
      }
    }

    set({ vault: newVault });

    try {
      const { appearanceSettings: freshSettings } = get();
      const result = await persistVault(newVault, freshSettings.vaultSyncEnabled, previousVault);

      if (!result.success) {
        await restorePreviousVault();
        logger.error('VaultSlice', `replaceVault: Persistence failed with error ${result.error}. Rolled back.`);
        return {
          success: false,
          replacedGroups: 0,
          replacedTabs: 0,
          error: result.error || 'SYNC_FAILED'
        };
      }
    } catch (error) {
      await restorePreviousVault();
      logger.error('VaultSlice', 'replaceVault: Persistence threw an error. Rolled back.', error);
      return { success: false, replacedGroups: 0, replacedTabs: 0, error: 'SYNC_FAILED' };
    }

    logger.info('VaultSlice', `replaceVault: Replaced vault with ${replacedGroups} groups and ${replacedTabs} tabs`);
    return { success: true, replacedGroups, replacedTabs };
  },

  restoreFromVault: async (id) => {
    const { vault, appearanceSettings } = get();
    const idStr = String(id);
    const itemIndex = vault.findIndex((v: VaultItem) => String(v.id) === idStr);

    if (itemIndex === -1) {
      let foundTab: VaultTab | null = null;
      for (const item of vault) {
        if ('tabs' in item && Array.isArray(item.tabs)) {
          const match = item.tabs.find((t) => String(t.id) === idStr);
          if (match) {
            foundTab = match;
            break;
          }
        }
      }
      if (!foundTab) return;

      const insertionIndex = await calculateInsertionIndex();
      const appendDestination: LiveRestoreDestination = { index: insertionIndex, groupId: null, finalIndex: null };
      const restored = await createLiveTabForVaultTab(foundTab, appendDestination, appearanceSettings);
      if (restored.entries.length > 0) {
        get().recordHistory(
          { type: 'add-tabs', payload: { tabs: restored.entries } },
          'Restore tab from vault',
          { notable: true }
        );
      }
      await get().syncLiveTabs();
      return;
    }

    const item = vault[itemIndex];
    const insertionIndex = await calculateInsertionIndex();
    const appendDestination: LiveRestoreDestination = { index: insertionIndex, groupId: null, finalIndex: null };

    if ('tabs' in item && Array.isArray(item.tabs)) {
      const vaultIsland = item as VaultIsland;
      const restored = await createLiveTabsForVaultIsland(vaultIsland, insertionIndex, appearanceSettings);
      await finishVaultIslandRestore(vaultIsland, restored);
      if (restored.entries.length > 0) {
        get().recordHistory(
          { type: 'add-tabs', payload: { tabs: restored.entries } },
          'Restore group from vault',
          { notable: true }
        );
      }
    } else {
      const restored = await createLiveTabForVaultTab(item as VaultTab, appendDestination, appearanceSettings);
      if (restored.entries.length > 0) {
        get().recordHistory(
          { type: 'add-tabs', payload: { tabs: restored.entries } },
          'Restore tab from vault',
          { notable: true }
        );
      }
    }

    await get().syncLiveTabs();
  },

  moveFromVault: async (id, placement) => {
    const { vault, appearanceSettings, persistVault, islands } = get();
    const idStr = String(id);
    const beforeVault = vault;
    const itemIndex = vault.findIndex((v: VaultItem) => String(v.id) === idStr);
    const item: VaultItem | null = itemIndex === -1 ? null : vault[itemIndex] ?? null;
    let nestedTab: VaultTab | null = null;
    if (!item) {
      for (const entry of vault) {
        if ('tabs' in entry && Array.isArray(entry.tabs)) {
          const match = entry.tabs.find((t) => String(t.id) === idStr);
          if (match) {
            nestedTab = match;
            break;
          }
        }
      }
    }
    if (!item && !nestedTab) return;

    const destination = resolveLiveRestoreDestination(islands, placement);
    const isGroup = Boolean(item && 'tabs' in item && Array.isArray(item.tabs));
    let restored: RestoredTabsResult;
    if (isGroup && item) {
      const vaultIsland = item as VaultIsland;
      restored = await createLiveTabsForVaultIsland(vaultIsland, destination.index, appearanceSettings);
      await finishVaultIslandRestore(vaultIsland, restored);
    } else {
      const vaultTab = item ? (item as VaultTab) : nestedTab;
      if (!vaultTab) return;
      const tabDestination: LiveRestoreDestination = item
        ? destination
        : { index: destination.index, groupId: null, finalIndex: null };
      restored = await createLiveTabForVaultTab(vaultTab, tabDestination, appearanceSettings);
    }
    if (restored.entries.length === 0) return;

    const newVault = item
      ? vault.filter((v: VaultItem) => String(v.id) !== idStr)
      : vault.map((entry) => {
          if ('tabs' in entry && Array.isArray(entry.tabs)) {
            const filteredTabs = entry.tabs.filter((t) => String(t.id) !== idStr);
            if (filteredTabs.length !== entry.tabs.length) {
              return { ...entry, tabs: filteredTabs };
            }
          }
          return entry;
        });
    set({ vault: newVault });
    const result = await persistVault(newVault, appearanceSettings.vaultSyncEnabled, beforeVault);
    if (!result.success) {
      set({ vault: beforeVault });
      try {
        await tabService.closeTabs(restored.newIds);
      } catch (error) {
        logger.warn('VaultSlice', 'moveFromVault: Could not close restored tabs after failed persist:', error);
      }
      logger.error('VaultSlice', `moveFromVault: Persistence failed with error ${result.error}. Vault was rolled back.`);
      return;
    }

    const steps: CommandRecord[] = [];
    const vaultDiff = createVaultDiff(beforeVault, newVault);
    if (vaultDiff) {
      steps.push({ type: 'vault-diff', payload: vaultDiff });
    }
    steps.push({ type: 'add-tabs', payload: { tabs: restored.entries } });
    const command: CommandRecord = steps.length === 1 ? steps[0] : { type: 'batch', payload: { steps } };
    get().recordHistory(command, isGroup ? 'Move group from vault' : 'Move tab from vault', { notable: true });

    await get().syncLiveTabs();
  },

  createVaultGroup: async () => {
    const { vault, appearanceSettings, persistVault } = get();
    const timestamp = Date.now();
    const newGroup: VaultItem = {
      id: `vault-group-new-${timestamp}`,
      title: '',
      color: 'grey',
      collapsed: false,
      tabs: [],
      savedAt: timestamp,
      originalId: -1
    };
    const newVault = [newGroup, ...vault];
    set({ vault: newVault });
    await persistVault(newVault, appearanceSettings.vaultSyncEnabled);
  },

  reorderVault: async (newVault) => {
    const { appearanceSettings, persistVault } = get();
    set({ vault: newVault });
    await persistVault(newVault, appearanceSettings.vaultSyncEnabled);
  },

  toggleVaultGroupCollapse: async (id) => {
    const { vault, isUpdating, appearanceSettings, persistVault } = get();
    const idStr = String(id);
    if (!idStr.startsWith('vault-')) return;

    const newVault = vault.map((item: VaultItem) => {
      if (String(item.id) === idStr && 'tabs' in item) {
        return { ...item, collapsed: !item.collapsed };
      }
      return item;
    });
    set({ vault: newVault });
    if (!isUpdating) await persistVault(newVault, appearanceSettings.vaultSyncEnabled);
  },

  sortVaultGroupsToTop: async () => {
    const { vault, appearanceSettings, reorderVault } = get();
    const vaultTabs: VaultTab[] = [];
    const vaultGroups: VaultIsland[] = [];

    for (const item of vault) {
      if ('tabs' in item && Array.isArray(item.tabs)) {
        vaultGroups.push(item as VaultIsland);
      } else {
        vaultTabs.push(item as VaultTab);
      }
    }

    const pinned = vaultTabs.filter(t => t.wasPinned);
    const loose = vaultTabs.filter(t => !t.wasPinned);
    let groups = [...vaultGroups];

    if (appearanceSettings.sortVaultGroupsByCount) {
      groups = groups.sort((a, b) => (b.tabs?.length || 0) - (a.tabs?.length || 0));
    }

    const sorted: VaultItem[] = [...pinned, ...groups, ...loose];
    if (sorted.every((item, idx) => item.id === vault[idx]?.id)) return;

    await reorderVault(sorted);
  },

  deleteVaultDuplicates: async () => {
    const { vault, appearanceSettings, persistVault } = get();

    interface TabRef {
      tab: VaultTab;
      islandId?: string;
      tabIndex?: number;
    }

    const urlMap = new Map<string, TabRef[]>();

    vault.forEach((item) => {
      if ('tabs' in item && Array.isArray(item.tabs)) {
        const island = item as VaultIsland;
        island.tabs.forEach((tab, index) => {
          const normalized = normalizeVaultUrl(tab.url);
          if (normalized) {
            const existing = urlMap.get(normalized) || [];
            existing.push({ tab, islandId: String(item.id), tabIndex: index });
            urlMap.set(normalized, existing);
          }
        });
      } else {
        const tab = item as VaultTab;
        const normalized = normalizeVaultUrl(tab.url);
        if (normalized) {
          const existing = urlMap.get(normalized) || [];
          existing.push({ tab });
          urlMap.set(normalized, existing);
        }
      }
    });

    const duplicateLooseTabIds = new Set<string>();
    const duplicateIslandTabs = new Map<string, Set<number>>();

    urlMap.forEach((refs) => {
      if (refs.length > 1) {
        refs.slice(1).forEach((ref) => {
          if (ref.islandId !== undefined && ref.tabIndex !== undefined) {
            const indices = duplicateIslandTabs.get(ref.islandId) || new Set<number>();
            indices.add(ref.tabIndex);
            duplicateIslandTabs.set(ref.islandId, indices);
          } else {
            duplicateLooseTabIds.add(String(ref.tab.id));
          }
        });
      }
    });

    if (duplicateLooseTabIds.size === 0 && duplicateIslandTabs.size === 0) return;

    const newVault: VaultItem[] = [];
    vault.forEach((item) => {
      const itemId = String(item.id);

      if ('tabs' in item && Array.isArray(item.tabs)) {
        const island = item as VaultIsland;
        const indicesToRemove = duplicateIslandTabs.get(itemId);

        if (indicesToRemove) {
          const newTabs = island.tabs.filter((_, index) => !indicesToRemove.has(index));
          newVault.push({ ...island, tabs: newTabs });
        } else {
          newVault.push(item);
        }
      } else {
        if (!duplicateLooseTabIds.has(itemId)) {
          newVault.push(item);
        }
      }
    });

    set({ vault: newVault });
    await persistVault(newVault, appearanceSettings.vaultSyncEnabled);

    const totalRemoved = duplicateLooseTabIds.size + Array.from(duplicateIslandTabs.values()).reduce((sum, set) => sum + set.size, 0);
    logger.info('VaultSlice', `Deleted ${totalRemoved} duplicate tabs from vault`);
  },

  deleteEmptyVaultGroups: async () => {
    const { vault, appearanceSettings, persistVault } = get();

    const newVault = vault.filter((item: VaultItem) => {
      if ('tabs' in item && Array.isArray(item.tabs)) {
        return item.tabs.length > 0;
      }
      return true;
    });

    const removedCount = vault.length - newVault.length;
    if (removedCount === 0) return;

    set({ vault: newVault });
    await persistVault(newVault, appearanceSettings.vaultSyncEnabled);
    logger.info('VaultSlice', `Deleted ${removedCount} empty groups from vault`);
  },

  removeFromVault: async (id) => {
    const { vault, appearanceSettings, persistVault } = get();
    const idStr = String(id);

    const isTopLevel = vault.some((v: VaultItem) => String(v.id) === idStr);

    let newVault: VaultItem[];
    if (isTopLevel) {
      newVault = vault.filter((v: VaultItem) => v && String(v.id) !== idStr);
    } else {
      newVault = vault.map((item: VaultItem) => {
        if ('tabs' in item && Array.isArray(item.tabs)) {
          const filteredTabs = item.tabs.filter((t) => String(t.id) !== idStr);
          if (filteredTabs.length !== item.tabs.length) {
            return { ...item, tabs: filteredTabs };
          }
        }
        return item;
      });
    }

    set({ vault: newVault });
    await persistVault(newVault, appearanceSettings.vaultSyncEnabled);
  },

  unsaveVaultTabsByUrl: async (url) => {
    const target = normalizeVaultUrl(url);
    if (!target) return;

    const hasWriteLock = typeof vaultService.withVaultWriteLock === 'function';

    const transaction = async () => {
      const { vault, appearanceSettings, effectiveSyncEnabled, persistVault } = get();
      const previousVault = vault;

      let latestVault = vault;
      if (typeof vaultService.loadVault === 'function') {
        const loaded = await vaultService.loadVault({ syncEnabled: effectiveSyncEnabled });
        if (loaded && Array.isArray(loaded.vault)) {
          latestVault = loaded.vault;
        }
      }

      let changed = false;
      const newVault: VaultItem[] = [];
      latestVault.forEach((item) => {
        if ('tabs' in item && Array.isArray(item.tabs)) {
          const filteredTabs = item.tabs.filter((t) => normalizeVaultUrl(t.url) !== target);
          if (filteredTabs.length !== item.tabs.length) {
            changed = true;
            newVault.push({ ...item, tabs: filteredTabs });
          } else {
            newVault.push(item);
          }
        } else {
          const vaultTab = item as VaultTab;
          if (normalizeVaultUrl(vaultTab.url) === target) {
            changed = true;
          } else {
            newVault.push(item);
          }
        }
      });

      if (!changed) return;
      set({ vault: newVault });
      try {
        await persistVault(newVault, appearanceSettings.vaultSyncEnabled, previousVault, hasWriteLock);
      } catch (error) {
        set({ vault: previousVault });
        throw error;
      }
    };

    if (hasWriteLock) {
      await vaultService.withVaultWriteLock(transaction);
    } else {
      await transaction();
    }
  },

  toggleVaultTabHint: async (id, hint) => {
    const { vault, appearanceSettings, persistVault } = get();
    if (hint === 'wasFrozen' && !appearanceSettings.restoreFrozenState) return;
    const idStr = String(id);

    const newVault = vault.map((item: VaultItem) => {
      if (String(item.id) === idStr && !('tabs' in item)) {
        const vaultTab = item as VaultTab;
        return { ...vaultTab, [hint]: !vaultTab[hint] };
      }
      if ('tabs' in item && Array.isArray(item.tabs)) {
        const vaultIsland = item as VaultIsland;
        const newTabs = vaultIsland.tabs.map((tab: VaultTab) => {
          if (String(tab.id) === idStr) {
            return { ...tab, [hint]: !tab[hint] };
          }
          return tab;
        });
        return { ...vaultIsland, tabs: newTabs };
      }
      return item;
    });

    set({ vault: newVault });
    await persistVault(newVault, appearanceSettings.vaultSyncEnabled);
  },

  clearVaultFrozenState: async () => {
    const { vault, appearanceSettings, persistVault } = get();
    let changed = false;

    const stripFrozen = (tab: VaultTab): VaultTab => {
      if (tab.wasFrozen === undefined) return tab;
      changed = true;
      const cleaned = { ...tab };
      delete cleaned.wasFrozen;
      return cleaned;
    };

    const newVault = vault.map((item: VaultItem) => {
      if ('tabs' in item && Array.isArray(item.tabs)) {
        const island = item as VaultIsland;
        const tabs = island.tabs.map(stripFrozen);
        return tabs.some((tab, index) => tab !== island.tabs[index])
          ? { ...island, tabs }
          : item;
      }
      return stripFrozen(item as VaultTab);
    });

    if (!changed) return;
    set({ vault: newVault });
    await persistVault(newVault, appearanceSettings.vaultSyncEnabled, vault);
  },
  };

  return wrapVaultSliceWithHistory(slice, get);
};
