import { syncSettings, syncLocalSettings } from '../store/utils';
import { AppearanceSettings } from '../types/index';
import { logger } from '../utils/logger';
import { LOCAL_UI_SETTINGS_KEY } from '../constants';

export interface LocalUISettings {
  dividerPosition?: number;
  showVault?: boolean;
  settingsPanelWidth?: number;
}

export const settingsService = {
  loadSettings: async () => {
    const result = await chrome.storage.sync.get(['appearanceSettings']);
    logger.info('SettingsService', 'Loaded sync settings:', {
      hasAppearanceSettings: !!result.appearanceSettings,
      vaultSyncEnabled: (result.appearanceSettings as AppearanceSettings)?.vaultSyncEnabled
    });
    return result;
  },

  saveSettings: (settings: Partial<{
    appearanceSettings: AppearanceSettings;
  }>) => {
    if (settings.appearanceSettings) {
      logger.info('SettingsService', 'Saving settings - vaultSyncEnabled:', settings.appearanceSettings.vaultSyncEnabled);
    }
    syncSettings(settings);
  },

  loadLocalSettings: async (): Promise<LocalUISettings> => {
    const result = await chrome.storage.local.get([LOCAL_UI_SETTINGS_KEY]);
    const settings = result[LOCAL_UI_SETTINGS_KEY] as LocalUISettings | undefined;
    logger.info('SettingsService', 'Loaded local UI settings:', {
      hasSettings: !!settings,
      dividerPosition: settings?.dividerPosition,
      showVault: settings?.showVault,
      settingsPanelWidth: settings?.settingsPanelWidth
    });
    return settings || {};
  },

  saveLocalSettings: (settings: LocalUISettings) => {
    logger.info('SettingsService', 'Saving local UI settings:', settings);
    syncLocalSettings(settings);
  },

  watchSettings: (
    callback: (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string
    ) => void | Promise<void>
  ) => {
    const listener = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string
    ) => {
      void (async () => {
        await callback(changes, areaName);
      })().catch((error: unknown) => {
        logger.error('SettingsService', 'Settings change listener failed:', error);
      });
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }
};
