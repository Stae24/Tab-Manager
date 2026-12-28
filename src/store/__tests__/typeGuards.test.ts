import { describe, it, expect } from 'vitest';
import { isAppearanceSettings, isVaultItems, defaultAppearanceSettings } from '../useStore';
import { mergeAppearanceSettings } from '../utils';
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
