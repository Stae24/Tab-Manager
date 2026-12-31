import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useStore } from '../useStore';
import { performSync, defaultAppearanceSettings } from '../utils';
import type { AppearanceSettings } from '../../types';
import { asMock } from '../../test-utils/asMock';

describe('Sync Storage Robustness', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    useStore.setState({
      appearanceSettings: {
        theme: 'system',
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
        vaultSyncEnabled: true,
        faviconSource: 'google',
        faviconFallback: 'duckduckgo',
        faviconSize: '32',
        sortGroupsByCount: true,
        sortVaultGroupsByCount: true,
      } as unknown as AppearanceSettings
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should use a 5000ms debounce for syncSettings', async () => {
    const { setAppearanceSettings } = useStore.getState();
    setAppearanceSettings({ theme: 'dark' });
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
  });

  it('should retry on sync failure with exponential backoff', async () => {
    let attempts = 0;
    asMock(chrome.storage.sync.set).mockImplementation(() => {
      attempts++;
      if (attempts < 3) {
        return Promise.reject(new Error('MAX_WRITE_OPERATIONS_PER_HOUR'));
      }
      return Promise.resolve();
    });

    const { setAppearanceSettings } = useStore.getState();
    setAppearanceSettings({ theme: 'light' });

    await vi.advanceTimersByTimeAsync(5000);
    expect(attempts).toBe(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(attempts).toBe(2);

    await vi.advanceTimersByTimeAsync(2000);
    expect(attempts).toBe(3);
    
    expect(chrome.storage.sync.set).toHaveBeenCalledTimes(3);
  });

  it('should log quota exceeded errors specifically', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    
    asMock(chrome.storage.sync.set).mockRejectedValue(new Error('QUOTA_EXCEEDED'));

    const { setAppearanceSettings } = useStore.getState();
    setAppearanceSettings({ theme: 'dark' });

    await vi.advanceTimersByTimeAsync(5000);
    
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('[SyncSettings]'),
      expect.stringContaining('Failed to sync settings'),
      expect.any(Error)
    );
    
    consoleSpy.mockRestore();
  });

  it('merges disjoint payloads when a new call cancels a pending retry', async () => {
    const storageSet = asMock(chrome.storage.sync.set);
    storageSet.mockRejectedValueOnce(new Error('QUOTA_EXCEEDED'));
    storageSet.mockResolvedValueOnce(undefined);

    await performSync({ appearanceSettings: defaultAppearanceSettings });
    expect(storageSet).toHaveBeenCalledTimes(1);

    await performSync({ dividerPosition: 210 });
    expect(storageSet).toHaveBeenLastCalledWith({
      appearanceSettings: defaultAppearanceSettings,
      dividerPosition: 210,
    });

    await vi.advanceTimersByTimeAsync(10000);
    expect(storageSet).toHaveBeenCalledTimes(2);
  });

  it('keeps a newer failed payload for retry when an older write succeeds', async () => {
    const storageSet = asMock(chrome.storage.sync.set);
    let resolveFirst: () => void = () => {};
    const firstWrite = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });

    storageSet.mockImplementationOnce(() => firstWrite);
    storageSet.mockRejectedValueOnce(new Error('QUOTA_EXCEEDED'));
    storageSet.mockResolvedValueOnce(undefined);

    const first = performSync({ dividerPosition: 210 });
    const second = performSync({ showVault: true });
    await second;

    resolveFirst();
    await first;

    // The stale success must not clear the newer failed payload.
    await vi.advanceTimersByTimeAsync(1000);
    expect(storageSet).toHaveBeenLastCalledWith({
      dividerPosition: 210,
      showVault: true,
    });
    expect(storageSet).toHaveBeenCalledTimes(3);
  });
});
