import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defaultAppearanceSettings } from '../utils';
import type { VaultItem } from '../../types';

const { mocks } = vi.hoisted(() => ({
  mocks: {
    vaultService: {
      loadVault: vi.fn(),
      migrateFromLegacy: vi.fn(),
      saveVault: vi.fn(),
      recoverVaultSync: vi.fn(),
      disableVaultSync: vi.fn(),
    },
    quotaService: {
      getVaultQuota: vi.fn(),
      cleanupOrphanedChunks: vi.fn(),
      logQuotaDetails: vi.fn(),
    },
    settingsService: {
      loadSettings: vi.fn(),
      loadLocalSettings: vi.fn(),
      saveSettings: vi.fn(),
      saveLocalSettings: vi.fn(),
      watchSettings: vi.fn(),
    },
    browser: {
      detectBrowser: vi.fn(),
      initBrowserCapabilities: vi.fn(),
      needsCompanionTabForSingleTabGroup: vi.fn(),
    },
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    },
    setDebugMode: vi.fn(),
  },
}));

vi.mock('../../services/vaultService', () => ({ vaultService: mocks.vaultService }));
vi.mock('../../services/quotaService', () => ({ quotaService: mocks.quotaService }));
vi.mock('../../services/settingsService', () => ({ settingsService: mocks.settingsService }));
vi.mock('../../utils/browser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/browser')>();
  return {
    ...actual,
    detectBrowser: mocks.browser.detectBrowser,
    initBrowserCapabilities: mocks.browser.initBrowserCapabilities,
    needsCompanionTabForSingleTabGroup: mocks.browser.needsCompanionTabForSingleTabGroup,
  };
});
vi.mock('../../utils/logger', () => ({
  logger: mocks.logger,
  setDebugMode: mocks.setDebugMode,
}));

const quota = { used: 10, total: 1000, percentage: 0.01, available: 990, warningLevel: 'none' as const, orphanedChunks: 0 };
const vaultItem: VaultItem = {
  id: 'vault-tab-1-1',
  title: 'Saved',
  url: 'https://saved.test',
  favicon: '',
  savedAt: 1,
  originalId: 1,
};

const appearance = { ...defaultAppearanceSettings, vaultSyncEnabled: true };

const configureDefaults = () => {
  mocks.settingsService.loadSettings.mockResolvedValue({ appearanceSettings: appearance });
  mocks.settingsService.loadLocalSettings.mockResolvedValue({});
  mocks.settingsService.saveSettings.mockResolvedValue(undefined);
  mocks.settingsService.saveLocalSettings.mockResolvedValue(undefined);
  mocks.settingsService.watchSettings.mockReturnValue(vi.fn());

  mocks.vaultService.migrateFromLegacy.mockResolvedValue({ migrated: false, fallbackToLocal: false });
  mocks.vaultService.loadVault.mockResolvedValue({ vault: [], timestamp: 0, fallbackToLocal: false });
  mocks.vaultService.recoverVaultSync.mockResolvedValue({ success: true, fallbackToLocal: false });
  mocks.vaultService.disableVaultSync.mockResolvedValue(undefined);

  mocks.quotaService.getVaultQuota.mockResolvedValue(quota);
  mocks.quotaService.cleanupOrphanedChunks.mockResolvedValue(0);
  mocks.quotaService.logQuotaDetails.mockResolvedValue(quota);

  mocks.browser.detectBrowser.mockResolvedValue('chrome');
  mocks.browser.initBrowserCapabilities.mockResolvedValue(true);
};

const importStoreAndWaitForInit = async () => {
  const { useStore } = await import('../useStore');
  await vi.waitFor(() => {
    expect(mocks.settingsService.watchSettings).toHaveBeenCalled();
  });
  return useStore;
};

describe('useStore initialization', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    configureDefaults();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads settings, local UI state, vault, and quota on startup', async () => {
    mocks.settingsService.loadSettings.mockResolvedValue({
      appearanceSettings: { ...appearance, debugMode: true },
    });
    mocks.settingsService.loadLocalSettings.mockResolvedValue({
      dividerPosition: 40,
      showVault: false,
      settingsPanelWidth: 500,
    });
    mocks.vaultService.migrateFromLegacy.mockResolvedValue({ migrated: true, itemCount: 1, from: 'legacy' });
    mocks.vaultService.loadVault.mockResolvedValue({
      vault: [vaultItem],
      timestamp: 12345,
      fallbackToLocal: false,
    });

    const useStore = await importStoreAndWaitForInit();
    const state = useStore.getState();

    expect(state.appearanceSettings.debugMode).toBe(true);
    expect(state.dividerPosition).toBe(40);
    expect(state.showVault).toBe(false);
    expect(state.settingsPanelWidth).toBe(500);
    expect(state.vault).toEqual([vaultItem]);
    expect(state.lastVaultTimestamp).toBe(12345);
    expect(state.effectiveSyncEnabled).toBe(true);
    expect(state.vaultQuota).toEqual(quota);
    expect(state.supportsGroupCollapse).toBe(true);
    expect(mocks.setDebugMode).toHaveBeenCalledWith(true);
    expect(mocks.quotaService.cleanupOrphanedChunks).not.toHaveBeenCalled();
    expect(mocks.browser.detectBrowser).toHaveBeenCalled();
    expect(mocks.vaultService.loadVault).toHaveBeenCalledWith({ syncEnabled: true });
  });

  it('uses default appearance settings when none are stored', async () => {
    mocks.settingsService.loadSettings.mockResolvedValue({});

    const useStore = await importStoreAndWaitForInit();
    const state = useStore.getState();

    expect(state.appearanceSettings).toEqual(defaultAppearanceSettings);
    expect(state.effectiveSyncEnabled).toBe(defaultAppearanceSettings.vaultSyncEnabled);
    expect(mocks.setDebugMode).toHaveBeenCalledWith(defaultAppearanceSettings.debugMode);
  });

  it('cleans up orphaned chunks and logs quota when sync is disabled', async () => {
    mocks.settingsService.loadSettings.mockResolvedValue({
      appearanceSettings: { ...defaultAppearanceSettings, vaultSyncEnabled: false },
    });
    mocks.quotaService.cleanupOrphanedChunks.mockResolvedValue(3);

    const useStore = await importStoreAndWaitForInit();
    const state = useStore.getState();

    expect(state.effectiveSyncEnabled).toBe(false);
    expect(mocks.quotaService.cleanupOrphanedChunks).toHaveBeenCalledTimes(1);
    expect(mocks.quotaService.logQuotaDetails).toHaveBeenCalledTimes(1);
    expect(state.vaultQuota).toEqual(quota);
  });

  it('disables sync and warns when legacy migration falls back to local', async () => {
    mocks.vaultService.migrateFromLegacy.mockResolvedValue({
      migrated: false,
      fallbackToLocal: true,
    });

    const useStore = await importStoreAndWaitForInit();
    const state = useStore.getState();

    expect(state.effectiveSyncEnabled).toBe(false);
    expect(state.showSyncDisabledWarning).toBe(true);
    expect(state.appearanceSettings.vaultSyncEnabled).toBe(false);
    expect(mocks.settingsService.saveSettings).toHaveBeenCalledWith({
      appearanceSettings: expect.objectContaining({ vaultSyncEnabled: false }),
    });
    expect(mocks.vaultService.loadVault).toHaveBeenCalledWith({ syncEnabled: false });
    expect(mocks.quotaService.cleanupOrphanedChunks).toHaveBeenCalled();
  });

  it('retries load failures and recovers sync through self-healing', async () => {
    vi.useFakeTimers();
    mocks.vaultService.loadVault.mockResolvedValue({
      vault: [vaultItem],
      timestamp: 99,
      fallbackToLocal: true,
    });
    mocks.vaultService.recoverVaultSync.mockResolvedValue({ success: true, fallbackToLocal: false });

    const { useStore } = await import('../useStore');
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => {
      expect(mocks.settingsService.watchSettings).toHaveBeenCalled();
    });

    const state = useStore.getState();
    expect(mocks.vaultService.loadVault).toHaveBeenCalledTimes(3);
    expect(mocks.vaultService.recoverVaultSync).toHaveBeenCalledWith([vaultItem]);
    expect(state.syncRecovered).toBe(true);
    expect(state.effectiveSyncEnabled).toBe(true);
    expect(state.vault).toEqual([vaultItem]);
    expect(state.lastVaultTimestamp).toBe(99);
  });

  it('disables sync when self-healing fails', async () => {
    vi.useFakeTimers();
    mocks.vaultService.loadVault.mockResolvedValue({
      vault: [vaultItem],
      timestamp: 99,
      fallbackToLocal: true,
    });
    mocks.vaultService.recoverVaultSync.mockResolvedValue({ success: false, fallbackToLocal: false });

    const { useStore } = await import('../useStore');
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => {
      expect(mocks.settingsService.watchSettings).toHaveBeenCalled();
    });

    const state = useStore.getState();
    expect(mocks.vaultService.disableVaultSync).toHaveBeenCalledWith([vaultItem]);
    expect(state.effectiveSyncEnabled).toBe(false);
    expect(state.showSyncDisabledWarning).toBe(true);
    expect(state.appearanceSettings.vaultSyncEnabled).toBe(false);
    expect(mocks.settingsService.saveSettings).toHaveBeenCalledWith({
      appearanceSettings: expect.objectContaining({ vaultSyncEnabled: false }),
    });
  });

  it('disables sync when self-healing throws', async () => {
    vi.useFakeTimers();
    mocks.vaultService.loadVault.mockResolvedValue({
      vault: [],
      timestamp: 1,
      fallbackToLocal: true,
    });
    mocks.vaultService.recoverVaultSync.mockRejectedValue(new Error('crypto unavailable'));

    const { useStore } = await import('../useStore');
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => {
      expect(mocks.settingsService.watchSettings).toHaveBeenCalled();
    });

    expect(useStore.getState().effectiveSyncEnabled).toBe(false);
    expect(mocks.logger.error).toHaveBeenCalled();
  });

  it('repairs invalid stored settings on load, saves them, and shows one toast', async () => {
    mocks.settingsService.loadSettings.mockResolvedValue({
      appearanceSettings: { ...appearance, theme: 'invalid', tabGap: 'wide' },
    });

    const useStore = await importStoreAndWaitForInit();
    const state = useStore.getState();

    expect(state.appearanceSettings.theme).toBe(defaultAppearanceSettings.theme);
    expect(state.appearanceSettings.tabGap).toBe(defaultAppearanceSettings.tabGap);
    expect(state.historyToast).toMatchObject({ kind: 'warning' });
    expect(state.historyToast?.message).toContain('Theme');
    expect(state.historyToast?.message).toContain('Tab Gap');
    expect(mocks.settingsService.saveSettings).toHaveBeenCalledWith({
      appearanceSettings: expect.objectContaining({
        theme: defaultAppearanceSettings.theme,
        tabGap: defaultAppearanceSettings.tabGap,
      }),
    });
  });

  it('does not show a toast when stored settings are clean', async () => {
    const useStore = await importStoreAndWaitForInit();
    expect(useStore.getState().historyToast).toBeNull();
  });

  it('applies the stored animation intensity on startup', async () => {
    mocks.settingsService.loadSettings.mockResolvedValue({
      appearanceSettings: { ...appearance, animationIntensity: 'subtle' },
    });
    try {
      await importStoreAndWaitForInit();
      expect(document.documentElement.dataset.animationIntensity).toBe('subtle');
    } finally {
      document.documentElement.removeAttribute('data-animation-intensity');
    }
  });

  it('logs an error when initialization fails', async () => {
    mocks.settingsService.loadSettings.mockRejectedValue(new Error('storage unavailable'));

    await import('../useStore');
    await vi.waitFor(() => {
      expect(mocks.logger.error).toHaveBeenCalledWith('Store', 'Initialization failed:', expect.any(Error));
    });
  });
});

describe('useStore settings watcher', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    configureDefaults();
  });

  const setupWatcher = async () => {
    const useStore = await importStoreAndWaitForInit();
    const watcher = mocks.settingsService.watchSettings.mock.calls[0][0] as (
      changes: Record<string, { newValue?: unknown }>,
      area: string
    ) => Promise<void> | void;
    return { useStore, watcher };
  };

  it('applies synced appearance changes and reloads newer vault metadata', async () => {
    const { useStore, watcher } = await setupWatcher();
    const newVault: VaultItem[] = [vaultItem];
    mocks.vaultService.loadVault.mockResolvedValue({ vault: newVault, timestamp: 500, fallbackToLocal: false });

    await watcher(
      {
        appearanceSettings: { newValue: { ...appearance, theme: 'dark' } },
        vault_meta: { newValue: { timestamp: 500 } },
      },
      'sync'
    );

    expect(useStore.getState().appearanceSettings.theme).toBe('dark');
    expect(useStore.getState().vault).toEqual(newVault);
    expect(useStore.getState().lastVaultTimestamp).toBe(500);
    expect(useStore.getState().vaultQuota).toEqual(quota);
  });

  it('ignores older vault metadata and changes while updating', async () => {
    const { useStore, watcher } = await setupWatcher();
    mocks.vaultService.loadVault.mockClear();
    useStore.setState({ lastVaultTimestamp: 500 });

    await watcher({ vault_meta: { newValue: { timestamp: 400 } } }, 'sync');
    expect(mocks.vaultService.loadVault).not.toHaveBeenCalled();

    useStore.setState({ isUpdating: true });
    await watcher({ vault_meta: { newValue: { timestamp: 900 } } }, 'sync');
    expect(mocks.vaultService.loadVault).not.toHaveBeenCalled();
  });

  it('disables sync when a watched vault reload falls back to local', async () => {
    const { useStore, watcher } = await setupWatcher();
    mocks.vaultService.loadVault.mockResolvedValue({ vault: [vaultItem], timestamp: 700, fallbackToLocal: true });

    await watcher({ vault_meta: { newValue: { timestamp: 700 } } }, 'sync');

    expect(useStore.getState().effectiveSyncEnabled).toBe(false);
    expect(useStore.getState().showSyncDisabledWarning).toBe(true);
    expect(mocks.settingsService.saveSettings).toHaveBeenCalled();
  });

  it('logs errors when a watched vault reload throws', async () => {
    const { watcher } = await setupWatcher();
    mocks.vaultService.loadVault.mockRejectedValue(new Error('load failed'));

    await watcher({ vault_meta: { newValue: { timestamp: 800 } } }, 'sync');

    expect(mocks.logger.error).toHaveBeenCalledWith('Store', 'Failed to sync vault from storage:', expect.any(Error));
  });

  it('updates local vault data only when sync is off and not updating', async () => {
    const { useStore, watcher } = await setupWatcher();
    useStore.setState({ effectiveSyncEnabled: false });
    const localVault = [vaultItem];

    await watcher({ vault: { newValue: localVault } }, 'local');
    expect(useStore.getState().vault).toEqual(localVault);

    useStore.setState({ vault: [] });
    useStore.setState({ isUpdating: true });
    await watcher({ vault: { newValue: localVault } }, 'local');
    expect(useStore.getState().vault).toEqual([]);

    useStore.setState({ isUpdating: false, effectiveSyncEnabled: true });
    await watcher({ vault: { newValue: localVault } }, 'local');
    expect(useStore.getState().vault).toEqual([]);
  });

  it('applies local UI settings changes', async () => {
    const { useStore, watcher } = await setupWatcher();

    await watcher(
      { ui_settings_local: { newValue: { dividerPosition: 25, showVault: false, settingsPanelWidth: 640 } } },
      'local'
    );

    expect(useStore.getState().dividerPosition).toBe(25);
    expect(useStore.getState().showVault).toBe(false);
    expect(useStore.getState().settingsPanelWidth).toBe(640);
  });

  it('ignores unrelated sync and local changes', async () => {
    const { useStore, watcher } = await setupWatcher();
    const snapshot = useStore.getState().appearanceSettings;

    await watcher({ other: { newValue: 1 } }, 'sync');
    await watcher({ other: { newValue: 1 } }, 'local');

    expect(useStore.getState().appearanceSettings).toEqual(snapshot);
  });

  it('sanitizes invalid appearance changes from sync and shows a warning toast', async () => {
    const { useStore, watcher } = await setupWatcher();
    mocks.settingsService.saveSettings.mockClear();

    await watcher(
      { appearanceSettings: { newValue: { ...appearance, theme: 'bogus', uiScale: Number.NaN } } },
      'sync'
    );

    const state = useStore.getState();
    expect(state.appearanceSettings.theme).toBe(defaultAppearanceSettings.theme);
    expect(state.appearanceSettings.uiScale).toBe(defaultAppearanceSettings.uiScale);
    expect(state.historyToast).toMatchObject({ kind: 'warning' });
    expect(state.historyToast?.message).toContain('Theme');
    expect(state.historyToast?.message).toContain('UI Scale');
    expect(mocks.settingsService.saveSettings).toHaveBeenCalledTimes(1);
    expect(mocks.settingsService.saveSettings).toHaveBeenCalledWith({
      appearanceSettings: expect.objectContaining({
        theme: defaultAppearanceSettings.theme,
        uiScale: defaultAppearanceSettings.uiScale,
      }),
    });
  });
});
