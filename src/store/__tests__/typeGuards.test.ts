import { describe, it, expect } from 'vitest';
import { isAppearanceSettings, isVaultItems, defaultAppearanceSettings } from '../useStore';
import { mergeAppearanceSettings, sanitizeAppearanceSettings, formatFixedSettingsMessage } from '../utils';
import { DEFAULT_MANAGER_PAGE_HOTKEY } from '../../utils/hotkeys';
import { VaultItem, VaultTab, Tab, Island } from '../../types';

describe('Type Guards', () => {
  describe('isAppearanceSettings', () => {
    it('should return true for valid appearance settings', () => {
      expect(isAppearanceSettings(defaultAppearanceSettings)).toBe(true);
    });

    it('should return false for missing fields', () => {
      const invalid = { ...defaultAppearanceSettings };
      Reflect.deleteProperty(invalid, 'theme');
      expect(isAppearanceSettings(invalid)).toBe(false);
    });

    it('should return false for invalid field types', () => {
      const invalid = { ...defaultAppearanceSettings, uiScale: '1' };
      expect(isAppearanceSettings(invalid)).toBe(false);
    });

    it('should return false for invalid enum values', () => {
      const invalid = { ...defaultAppearanceSettings, theme: 'invalid' };
      expect(isAppearanceSettings(invalid)).toBe(false);
    });

    it('should accept legacy settings without vault indicator fields', () => {
      const legacy = { ...defaultAppearanceSettings };
      delete (legacy as Partial<typeof legacy>).vaultIndicatorStyle;
      delete (legacy as Partial<typeof legacy>).vaultIndicatorColor;
      delete (legacy as Partial<typeof legacy>).vaultIndicatorBorderWidth;

      expect(isAppearanceSettings(legacy)).toBe(true);
      expect(mergeAppearanceSettings(legacy)).toMatchObject({
        vaultIndicatorStyle: 'icon',
        vaultIndicatorColor: '#00d4ff',
        vaultIndicatorBorderWidth: 2,
      });
    });

    it('should reject invalid vault indicator field values', () => {
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, vaultIndicatorStyle: 'glow' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, vaultIndicatorColor: 'cyan' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, vaultIndicatorBorderWidth: 9 })).toBe(false);
    });

    it('should sanitize invalid vault indicator values when merging', () => {
      const merged = mergeAppearanceSettings({
        ...defaultAppearanceSettings,
        vaultIndicatorStyle: 'glow',
        vaultIndicatorColor: 'nope',
        vaultIndicatorBorderWidth: 99,
      });

      expect(merged).toMatchObject({
        vaultIndicatorStyle: 'icon',
        vaultIndicatorColor: '#00d4ff',
        vaultIndicatorBorderWidth: 4,
      });
    });

    it('should default link context menu settings to on and validate their type', () => {
      const legacy = { ...defaultAppearanceSettings };
      delete (legacy as Partial<typeof legacy>).contextMenuSaveLink;
      delete (legacy as Partial<typeof legacy>).contextMenuUnsaveLink;

      expect(isAppearanceSettings(legacy)).toBe(true);
      expect(mergeAppearanceSettings(legacy)).toMatchObject({
        contextMenuSaveLink: true,
        contextMenuUnsaveLink: true,
      });
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, contextMenuSaveLink: 'yes' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, contextMenuUnsaveLink: 'no' })).toBe(false);
    });

    it('should reject non-number values for the new spacing and sizing settings', () => {
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, searchBarMinWidth: '192' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, searchBarFontSize: '14' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, searchBarIconSize: '16' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, groupTabGap: '4' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, groupHeaderPaddingTop: '8' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, groupHeaderPaddingBottom: '8' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, groupHeaderPaddingLeft: '12' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, groupHeaderPaddingRight: '12' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, groupHeaderGap: '8' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, groupBorderWidth: '2' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, tabPaddingTop: '8' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, tabPaddingBottom: '8' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, tabPaddingLeft: '12' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, tabPaddingRight: '12' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, tabActionButtonGap: '6' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, tabFaviconDisplaySize: '16' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, activeIndicatorWidth: '2' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, activeIndicatorHeight: '12' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, tabIndicatorIconSize: '14' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, tabBorderWidth: '1' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, contextMenuItemPaddingX: '8' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, contextMenuItemPaddingY: '4' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, contextMenuItemFontSize: '10' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, contextMenuItemGap: '8' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, dialogPadding: '16' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, dropzonePadding: '40' })).toBe(false);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, emptyStatePadding: '16' })).toBe(false);
    });

    it('accepts legacy theme elements without borders and rejects invalid borders', () => {
      const legacy = { ...defaultAppearanceSettings, themeElements: { ...defaultAppearanceSettings.themeElements } };
      delete (legacy.themeElements as Partial<typeof legacy.themeElements>).borders;
      expect(isAppearanceSettings(legacy)).toBe(true);
      expect(isAppearanceSettings({ ...defaultAppearanceSettings, themeElements: { ...defaultAppearanceSettings.themeElements, borders: 'yes' } })).toBe(false);
    });

    it('should merge defaults for legacy settings without the new spacing fields', () => {
      const legacy = { ...defaultAppearanceSettings };
      delete (legacy as Partial<typeof legacy>).searchBarMinWidth;
      delete (legacy as Partial<typeof legacy>).groupTabGap;
      delete (legacy as Partial<typeof legacy>).contextMenuItemFontSize;
      delete (legacy as Partial<typeof legacy>).dialogPadding;
      delete (legacy as Partial<typeof legacy>).emptyStatePadding;

      expect(isAppearanceSettings(legacy)).toBe(true);
      expect(mergeAppearanceSettings(legacy)).toMatchObject({
        searchBarMinWidth: 192,
        groupTabGap: 4,
        contextMenuItemFontSize: 10,
        dialogPadding: 16,
        emptyStatePadding: 16,
      });
    });
  });

  describe('isVaultItems', () => {
    const validTab: Tab = {
      id: 'live-tab-1',
      title: 'Test Tab',
      url: 'https://test.com',
      favicon: '',
      active: true,
      discarded: false,
      windowId: 1,
      index: 0,
      groupId: -1
    };

    const validIsland: Island = {
      id: 'live-group-1',
      title: 'Test Group',
      color: 'blue',
      collapsed: false,
      tabs: [validTab]
    };

    const validVaultTab: VaultItem = {
      id: 'vault-tab-1',
      title: 'Test Tab',
      url: 'https://test.com',
      favicon: '',
      savedAt: Date.now(),
      originalId: 1
    };

    const validVaultTab2: VaultTab = {
      id: 'vault-tab-2',
      title: 'Test Tab 2',
      url: 'https://test2.com',
      favicon: '',
      savedAt: Date.now(),
      originalId: 2
    };

    const validVaultIsland: VaultItem = {
      id: 'vault-group-1',
      title: 'Test Group',
      color: 'blue',
      collapsed: false,
      tabs: [validVaultTab2],
      savedAt: Date.now(),
      originalId: 1
    };

    it('should return true for valid vault items array', () => {
      expect(isVaultItems([validVaultTab, validVaultIsland])).toBe(true);
    });

    it('should return true for empty array', () => {
      expect(isVaultItems([])).toBe(true);
    });

    it('should return false for non-array', () => {
      expect(isVaultItems({})).toBe(false);
    });

    it('should return false if any item is invalid', () => {
      const invalidVaultTab = { ...validVaultTab };
      Reflect.deleteProperty(invalidVaultTab, 'savedAt');
      expect(isVaultItems([validVaultTab, invalidVaultTab])).toBe(false);
    });

    it('should return false if any nested tab is invalid', () => {
      const invalidIsland = { ...validVaultIsland, tabs: [{ ...validVaultTab, url: 123 } as unknown as VaultTab] };
      expect(isVaultItems([invalidIsland])).toBe(false);
    });
  });
});

describe('sanitizeAppearanceSettings', () => {
  it('replaces present invalid fields with defaults and reports them', () => {
    const { settings, fixedFields } = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      theme: 'invalid',
      showFavicons: 'yes',
      tabGap: '4',
      customFontFamily: 42,
    });

    expect(settings.theme).toBe(defaultAppearanceSettings.theme);
    expect(settings.showFavicons).toBe(defaultAppearanceSettings.showFavicons);
    expect(settings.tabGap).toBe(defaultAppearanceSettings.tabGap);
    expect(settings.customFontFamily).toBe(defaultAppearanceSettings.customFontFamily);
    expect(fixedFields).toEqual(['theme', 'showFavicons', 'tabGap', 'customFontFamily']);
  });

  it('rejects non-finite numbers', () => {
    const { settings, fixedFields } = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      uiScale: Number.NaN,
      settingsScale: Number.POSITIVE_INFINITY,
    });

    expect(settings.uiScale).toBe(defaultAppearanceSettings.uiScale);
    expect(settings.settingsScale).toBe(defaultAppearanceSettings.settingsScale);
    expect(fixedFields).toEqual(['uiScale', 'settingsScale']);
  });

  it('fills missing optional and nested theme fields silently', () => {
    const partialTheme = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      themeElements: { accent: 'custom' },
    });
    expect(partialTheme.settings.themeElements).toEqual({
      background: true,
      panels: true,
      text: true,
      borders: true,
      accent: 'custom',
    });
    expect(partialTheme.fixedFields).toEqual([]);

    const legacy = { ...defaultAppearanceSettings };
    delete (legacy as Partial<typeof legacy>).searchDebounce;
    delete (legacy as Partial<typeof legacy>).tabGap;
    const second = sanitizeAppearanceSettings(legacy);
    expect(second.fixedFields).toEqual([]);
    expect(second.settings.searchDebounce).toBe(defaultAppearanceSettings.searchDebounce);
    expect(second.settings.tabGap).toBe(defaultAppearanceSettings.tabGap);
  });

  it('reports invalid nested theme element values', () => {
    const { settings, fixedFields } = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      themeElements: { background: 'yes', panels: true, text: true, accent: 'weird' },
    });

    expect(settings.themeElements.background).toBe(true);
    expect(settings.themeElements.accent).toBe('theme');
    expect(fixedFields).toEqual(['themeElements.background', 'themeElements.accent']);
  });

  it('migrates boolean themeElements.accent without reporting a fix', () => {
    const { settings, fixedFields } = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      accentColor: '#112233',
      themeElements: { background: true, panels: true, text: true, accent: true },
    });

    expect(settings.themeElements.accent).toBe('custom');
    expect(fixedFields).toEqual([]);
  });

  it('returns defaults for non-object input', () => {
    const { settings, fixedFields } = sanitizeAppearanceSettings('not-settings');
    expect(settings).toEqual(defaultAppearanceSettings);
    expect(fixedFields).toEqual([]);
  });

  it('reports malformed hotkey bindings', () => {
    const { settings, fixedFields } = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      sidebarToggleHotkey: { code: '', ctrl: true, meta: true, alt: false, shift: true },
      managerPageHotkey: { code: 'KeyM' },
    });

    expect(settings.sidebarToggleHotkey).toEqual(defaultAppearanceSettings.sidebarToggleHotkey);
    expect(settings.managerPageHotkey).toEqual(defaultAppearanceSettings.managerPageHotkey);
    expect(fixedFields).toEqual(['sidebarToggleHotkey', 'managerPageHotkey']);
  });

  it('migrates the old manager hotkey default once and keeps custom bindings', () => {
    const oldDefault = { code: 'KeyM', ctrl: true, meta: true, alt: false, shift: true };
    const legacy = { ...defaultAppearanceSettings, managerPageHotkey: oldDefault };
    delete (legacy as Partial<typeof legacy>).hotkeyDefaultsVersion;
    const migrated = sanitizeAppearanceSettings(legacy);
    expect(migrated.settings.managerPageHotkey).toEqual(DEFAULT_MANAGER_PAGE_HOTKEY);
    expect(migrated.settings.hotkeyDefaultsVersion).toBe(1);
    expect(migrated.fixedFields).toEqual([]);

    const custom = { code: 'KeyK', ctrl: true, meta: false, alt: false, shift: true };
    const customLegacy = { ...defaultAppearanceSettings, managerPageHotkey: custom };
    delete (customLegacy as Partial<typeof customLegacy>).hotkeyDefaultsVersion;
    const kept = sanitizeAppearanceSettings(customLegacy);
    expect(kept.settings.managerPageHotkey).toEqual(custom);
    expect(kept.settings.hotkeyDefaultsVersion).toBe(1);
    expect(kept.fixedFields).toEqual([]);

    const chosenLater = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      managerPageHotkey: oldDefault,
      hotkeyDefaultsVersion: 1,
    });
    expect(chosenLater.settings.managerPageHotkey).toEqual(oldDefault);
    expect(chosenLater.fixedFields).toEqual([]);

    const fromZero = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      managerPageHotkey: oldDefault,
      hotkeyDefaultsVersion: 0,
    });
    expect(fromZero.settings.managerPageHotkey).toEqual(DEFAULT_MANAGER_PAGE_HOTKEY);
  });

  it('migrates legacy panel header padding without reporting a fix', () => {
    const legacy = { ...defaultAppearanceSettings, panelHeaderPaddingY: 12, panelHeaderPaddingX: 18 };
    delete (legacy as Partial<typeof legacy>).panelHeaderPaddingTop;
    delete (legacy as Partial<typeof legacy>).panelHeaderPaddingBottom;
    delete (legacy as Partial<typeof legacy>).panelHeaderPaddingLeft;
    delete (legacy as Partial<typeof legacy>).panelHeaderPaddingRight;

    const { settings, fixedFields } = sanitizeAppearanceSettings(legacy);
    expect(settings.panelHeaderPaddingTop).toBe(12);
    expect(settings.panelHeaderPaddingBottom).toBe(12);
    expect(settings.panelHeaderPaddingLeft).toBe(18);
    expect(settings.panelHeaderPaddingRight).toBe(18);
    expect(fixedFields).toEqual([]);

    const invalid = sanitizeAppearanceSettings({ ...defaultAppearanceSettings, panelHeaderPaddingY: '8' });
    expect(invalid.fixedFields).toContain('panelHeaderPaddingY');
  });

  it('handles the borders theme element on old and invalid stored data', () => {
    const legacy = { ...defaultAppearanceSettings, themeElements: { ...defaultAppearanceSettings.themeElements } };
    delete (legacy.themeElements as Partial<typeof legacy.themeElements>).borders;
    const merged = sanitizeAppearanceSettings(legacy);
    expect(merged.settings.themeElements.borders).toBe(true);
    expect(merged.fixedFields).toEqual([]);

    const invalid = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      themeElements: { ...defaultAppearanceSettings.themeElements, borders: 'yes' },
    });
    expect(invalid.settings.themeElements.borders).toBe(true);
    expect(invalid.fixedFields).toEqual(['themeElements.borders']);

    const disabled = sanitizeAppearanceSettings({
      ...defaultAppearanceSettings,
      themeElements: { ...defaultAppearanceSettings.themeElements, borders: false },
    });
    expect(disabled.settings.themeElements.borders).toBe(false);
    expect(disabled.fixedFields).toEqual([]);
  });

  it('formats a readable toast message', () => {
    expect(formatFixedSettingsMessage(['theme', 'tabGap'])).toBe('Fixed 2 invalid settings: Theme and Tab Gap');
    expect(formatFixedSettingsMessage(['themeElements.background'])).toBe('Fixed 1 invalid setting: Backgrounds');
    expect(formatFixedSettingsMessage(['theme', 'tabGap', 'uiScale', 'themeElements.background']))
      .toBe('Fixed 4 invalid settings: Theme, Tab Gap, UI Scale, and 1 more');
  });
});
