import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sidebarService, setupSidebarMessageListener } from '../sidebarService';
import { vaultService } from '../vaultService';
import { resetSidebarApiCache } from '../../utils/browser';

const { defaultAppearanceSettings: defaultSettings } = vi.hoisted(() => ({
    defaultAppearanceSettings: {
        toolbarClickAction: 'toggle-sidebar',
        focusExistingTab: true
    }
}));

const { mockLogger, mockSettingsUtils } = vi.hoisted(() => ({
    mockLogger: {
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn()
    },
    mockSettingsUtils: {
        mergeAppearanceSettings: vi.fn((settings) => ({
            toolbarClickAction: 'toggle-sidebar',
            focusExistingTab: true,
            ...settings
        })),
        defaultAppearanceSettings: {
            toolbarClickAction: 'toggle-sidebar',
            focusExistingTab: true
        }
    }
}));

vi.mock('../../utils/logger', () => ({
    logger: mockLogger,
    setDebugMode: vi.fn()
}));

vi.mock('../../store/utils', () => mockSettingsUtils);

import { defaultAppearanceSettings } from '../../store/utils';

describe('sidebarService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sidebarService.clearSidePanelOpenWindows();
        // Default mocks for chrome API
        (chrome.tabs.query as any).mockResolvedValue([]);
        (chrome.tabs.create as any).mockResolvedValue({ id: 99 });
        (chrome.tabs.update as any).mockResolvedValue({});
        (chrome.windows.update as any).mockResolvedValue({});
        (chrome.storage.sync.get as any).mockResolvedValue({});
        (chrome.storage.session.get as any).mockResolvedValue({});
        (chrome.storage.session.set as any).mockResolvedValue(undefined);
        (chrome.sidePanel.open as any).mockResolvedValue(undefined);
        (chrome.sidePanel.setOptions as any).mockResolvedValue(undefined);
        (chrome.contextMenus.create as any).mockResolvedValue(undefined);
        (chrome.contextMenus.removeAll as any).mockResolvedValue(undefined);
        (chrome.contextMenus.update as any).mockResolvedValue(undefined);
    });

    describe('loadSettings', () => {
        it('should return default settings if storage is empty', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({});
            const settings = await sidebarService.loadSettings();
            expect(settings.toolbarClickAction).toBe('toggle-sidebar');
        });

        it('should merge saved settings with defaults', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { theme: 'dark' }
            });
            const settings = await sidebarService.loadSettings();
            expect(settings.theme).toBe('dark');
            expect(settings.toolbarClickAction).toBe('toggle-sidebar'); // Default
        });
    });

    describe('sticky state management', () => {
        it('should get window sticky state', async () => {
            (chrome.storage.session.get as any).mockResolvedValue({ sidebarStickyState: { 10: true } });
            const state = await sidebarService.getWindowStickyState(10);
            expect(state).toBe(true);
        });

        it('should set window sticky state', async () => {
            (chrome.storage.session.get as any).mockResolvedValue({ sidebarStickyState: { 5: false } });
            await sidebarService.setWindowStickyState(10, true);
            expect(chrome.storage.session.set).toHaveBeenCalledWith({
                sidebarStickyState: { 5: false, 10: true }
            });
        });

        it('should toggle window sticky state', async () => {
            (chrome.storage.session.get as any).mockResolvedValue({ sidebarStickyState: { 10: false } });
            const newState = await sidebarService.toggleWindowStickyState(10);
            expect(newState).toBe(true);
            expect(chrome.storage.session.set).toHaveBeenCalledWith({
                sidebarStickyState: { 10: true }
            });
        });
    });

    describe('handleToolbarClick', () => {
        it('should open sidePanel when action is toggle-sidebar', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { toolbarClickAction: 'toggle-sidebar' }
            });
            (chrome.tabs.query as any).mockResolvedValue([{ id: 1, windowId: 10, url: 'https://example.com' }]);

            await sidebarService.initialize();
            await sidebarService.handleToolbarClick(10);

            expect(chrome.sidePanel.open).toHaveBeenCalledWith({ windowId: 10 });
        });

        it('should open manager page when action is open-manager-page', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { toolbarClickAction: 'open-manager-page', focusExistingTab: false }
            });
            (chrome.tabs.query as any).mockImplementation((query: any) => {
                if (query.active) return Promise.resolve([{ id: 1, windowId: 10, url: 'https://example.com' }]);
                return Promise.resolve([]);
            });

            // Prime the cached toolbarClickAction via initialize()
            await sidebarService.initialize();

            await sidebarService.handleToolbarClick(10);

            expect(chrome.tabs.create).toHaveBeenCalled();
            // Side panel should NOT be opened when action is open-manager-page
            expect(chrome.sidePanel.open).not.toHaveBeenCalled();
        });
    });

    describe('openManagerPage', () => {
        it('should create a new tab if no manager page exists', async () => {
            (chrome.tabs.query as any).mockResolvedValue([]);
            await sidebarService.openManagerPage();
            expect(chrome.tabs.create).toHaveBeenCalledWith({
                url: expect.stringContaining('index.html')
            });
        });

        it('should focus existing tab if settings allow', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { focusExistingTab: true }
            });
            (chrome.tabs.query as any).mockResolvedValue([{ id: 101, windowId: 2, url: 'index.html' }]);

            await sidebarService.openManagerPage();

            expect(chrome.tabs.update).toHaveBeenCalledWith(101, { active: true });
            expect(chrome.windows.update).toHaveBeenCalledWith(2, { focused: true });
        });

        it('should pin existing tab when autoPinTabManager is true and tab is not pinned', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { focusExistingTab: true, autoPinTabManager: true }
            });
            (chrome.tabs.query as any).mockResolvedValue([{ id: 101, windowId: 2, url: 'index.html', pinned: false }]);

            await sidebarService.openManagerPage();

            expect(chrome.tabs.update).toHaveBeenCalledWith(101, { active: true });
            expect(chrome.tabs.update).toHaveBeenCalledWith(101, { pinned: true });
        });

        it('should not pin existing tab when autoPinTabManager is true but tab is already pinned', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { focusExistingTab: true, autoPinTabManager: true }
            });
            (chrome.tabs.query as any).mockResolvedValue([{ id: 101, windowId: 2, url: 'index.html', pinned: true }]);

            await sidebarService.openManagerPage();

            expect(chrome.tabs.update).toHaveBeenCalledWith(101, { active: true });
            expect(chrome.tabs.update).toHaveBeenCalledTimes(1);
        });
    });

    describe('Context Menus', () => {
        it('should setup context menus', async () => {
            await sidebarService.setupContextMenus();
            expect(chrome.contextMenus.removeAll).toHaveBeenCalled();
            expect(chrome.contextMenus.create).toHaveBeenCalledWith(expect.objectContaining({ id: 'toggle-sidebar' }));
        });

        it('should handle context menu click: toggle-sidebar', async () => {
            await sidebarService.handleContextMenuClick({ menuItemId: 'toggle-sidebar' }, { windowId: 10 } as any);
            expect(chrome.sidePanel.open).toHaveBeenCalledWith({ windowId: 10 });
        });

        it('should handle context menu click: updateToolbarClickAction', async () => {
            await sidebarService.handleContextMenuClick({ menuItemId: 'toolbar-click-toggle-sidebar' }, { windowId: 10 } as any);
            expect(chrome.storage.sync.set).toHaveBeenCalledWith(expect.objectContaining({
                appearanceSettings: expect.objectContaining({ toolbarClickAction: 'toggle-sidebar' })
            }));
        });

        it('should handle context menu click: open-manager-page and pin tab when autoPinTabManager is true', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { autoPinTabManager: true, focusExistingTab: false }
            });
            (chrome.tabs.query as any).mockResolvedValue([]);
            (chrome.tabs.create as any).mockResolvedValue({ id: 123, url: 'index.html', pinned: false });

            await sidebarService.handleContextMenuClick({ menuItemId: 'open-manager-page' }, { windowId: 10 } as any);

            expect(chrome.tabs.create).toHaveBeenCalledWith({ url: expect.stringContaining('index.html') });
            expect(chrome.tabs.update).toHaveBeenCalledWith(123, { pinned: true });
        });

        it('should handle context menu click: open-manager-page without pinning when autoPinTabManager is false', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { autoPinTabManager: false, focusExistingTab: false }
            });
            (chrome.tabs.query as any).mockResolvedValue([]);
            (chrome.tabs.create as any).mockResolvedValue({ id: 123, url: 'index.html', pinned: false });

            await sidebarService.handleContextMenuClick({ menuItemId: 'open-manager-page' }, { windowId: 10 } as any);

            expect(chrome.tabs.create).toHaveBeenCalledWith({ url: expect.stringContaining('index.html') });
            expect(chrome.tabs.update).not.toHaveBeenCalled();
        });

        it('should create both link context menu items by default', async () => {
            await sidebarService.setupContextMenus();

            expect(chrome.contextMenus.create).toHaveBeenCalledWith(expect.objectContaining({
                id: 'save-link-to-vault',
                title: 'Save Link to Vault',
                contexts: ['link']
            }));
            expect(chrome.contextMenus.create).toHaveBeenCalledWith(expect.objectContaining({
                id: 'unsave-link-from-vault',
                title: 'Unsave Link from Vault',
                contexts: ['link']
            }));
        });

        it('should hide both link context menu items when their settings are off', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { contextMenuSaveLink: false, contextMenuUnsaveLink: false }
            });

            await sidebarService.setupContextMenus();

            expect(chrome.contextMenus.create).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'save-link-to-vault' }));
            expect(chrome.contextMenus.create).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'unsave-link-from-vault' }));
        });

        it('should enable each link context menu item separately', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({
                appearanceSettings: { contextMenuSaveLink: false, contextMenuUnsaveLink: true }
            });

            await sidebarService.setupContextMenus();

            expect(chrome.contextMenus.create).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'save-link-to-vault' }));
            expect(chrome.contextMenus.create).toHaveBeenCalledWith(expect.objectContaining({ id: 'unsave-link-from-vault' }));
        });

        it('should save the clicked link to the vault', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({ appearanceSettings: { vaultSyncEnabled: false } });
            const saveSpy = vi.spyOn(vaultService, 'saveLinkToVault').mockResolvedValue({ success: true, added: true });

            await sidebarService.handleContextMenuClick(
                { menuItemId: 'save-link-to-vault', linkUrl: 'https://example.com', selectionText: 'Example' },
                undefined
            );

            expect(saveSpy).toHaveBeenCalledWith('https://example.com', 'Example', { syncEnabled: false });
            saveSpy.mockRestore();
        });

        it('should unsave the clicked link from the vault', async () => {
            (chrome.storage.sync.get as any).mockResolvedValue({ appearanceSettings: { vaultSyncEnabled: true } });
            const unsaveSpy = vi.spyOn(vaultService, 'unsaveLinkFromVault').mockResolvedValue({ success: true, removed: 1 });

            await sidebarService.handleContextMenuClick(
                { menuItemId: 'unsave-link-from-vault', linkUrl: 'https://example.com' },
                undefined
            );

            expect(unsaveSpy).toHaveBeenCalledWith('https://example.com', { syncEnabled: true });
            unsaveSpy.mockRestore();
        });

        it('should ignore link menu clicks without a link URL', async () => {
            const saveSpy = vi.spyOn(vaultService, 'saveLinkToVault').mockResolvedValue({ success: true, added: true });

            await sidebarService.handleContextMenuClick({ menuItemId: 'save-link-to-vault' }, undefined);

            expect(saveSpy).not.toHaveBeenCalled();
            saveSpy.mockRestore();
        });
    });

    describe('setupSidebarMessageListener', () => {
        it('should handle SIDEBAR_TOGGLE_WINDOW', async () => {
            const sendResponse = vi.fn();

            const handled = setupSidebarMessageListener(
                { type: 'SIDEBAR_TOGGLE_WINDOW', windowId: 10 },
                {} as any,
                sendResponse
            );

            expect(handled).toBe(true);
            await vi.waitFor(() => expect(chrome.sidePanel.open).toHaveBeenCalledWith({ windowId: 10 }));
            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ success: true, isOpen: true }));
        });

        it('should handle SIDEBAR_GET_STICKY_STATE', async () => {
            const sendResponse = vi.fn();
            (chrome.storage.session.get as any).mockResolvedValue({ sidebarStickyState: { 10: true } });

            const handled = setupSidebarMessageListener(
                { type: 'SIDEBAR_GET_STICKY_STATE', windowId: 10 },
                {} as any,
                sendResponse
            );

            expect(handled).toBe(true);
            await new Promise(resolve => setTimeout(resolve, 10));
            expect(sendResponse).toHaveBeenCalledWith({ success: true, isSticky: true });
        });
    });

    describe('Helper Functions', () => {
        it('isManagerPage should identify extension URL', () => {
            const managerUrl = chrome.runtime.getURL('index.html');
            expect(sidebarService.isManagerPage(managerUrl)).toBe(true);
            expect(sidebarService.isManagerPage(managerUrl + '?query=1')).toBe(true);
            expect(sidebarService.isManagerPage('https://google.com')).toBe(false);
        });
    });

    describe('sidebar API branching', () => {
        const originalChrome = global.chrome;

        const setChromeApi = (api: 'chrome' | 'opera' | 'none') => {
            resetSidebarApiCache();
            const custom = { ...(originalChrome as any) } as any;
            if (api === 'chrome') {
                custom.sidePanel = {
                    open: vi.fn().mockResolvedValue(undefined),
                    setOptions: vi.fn().mockResolvedValue(undefined)
                };
                custom.sidebarAction = undefined;
            } else if (api === 'opera') {
                custom.sidePanel = undefined;
                custom.sidebarAction = {};
            } else {
                custom.sidePanel = undefined;
                custom.sidebarAction = undefined;
            }
            global.chrome = custom;
        };

        afterEach(() => {
            global.chrome = originalChrome;
            resetSidebarApiCache();
        });

        it('should open sidePanel when API is chrome', async () => {
            setChromeApi('chrome');

            const isOpen = await sidebarService.toggleSidePanel(10);

            expect(isOpen).toBe(true);
            expect((global.chrome as any).sidePanel.open).toHaveBeenCalledWith({ windowId: 10 });
        });

        it('should fall back to manager page when API is opera', async () => {
            setChromeApi('opera');
            (global.chrome as any).tabs.query = vi.fn().mockResolvedValue([]);
            (global.chrome as any).tabs.create = vi.fn().mockResolvedValue({ id: 5 });

            const isOpen = await sidebarService.toggleSidePanel(10);

            expect(isOpen).toBe(true);
            expect((global.chrome as any).tabs.create).toHaveBeenCalled();
            expect((global.chrome as any).sidePanel?.open).not.toBeDefined();
        });

        it('should fall back to manager page when API is none', async () => {
            setChromeApi('none');
            (global.chrome as any).tabs.query = vi.fn().mockResolvedValue([]);
            (global.chrome as any).tabs.create = vi.fn().mockResolvedValue({ id: 6 });

            const isOpen = await sidebarService.toggleSidePanel(10);

            expect(isOpen).toBe(true);
            expect((global.chrome as any).tabs.create).toHaveBeenCalled();
        });

        it('should fall back to manager page from context menu when API is not chrome', async () => {
            setChromeApi('opera');
            (global.chrome as any).tabs.query = vi.fn().mockResolvedValue([]);
            (global.chrome as any).tabs.create = vi.fn().mockResolvedValue({ id: 7 });

            await sidebarService.handleContextMenuClick({ menuItemId: 'toggle-sidebar' }, { windowId: 10 } as any);

            expect((global.chrome as any).tabs.create).toHaveBeenCalled();
        });

        it('should open sidePanel from context menu when API is chrome', async () => {
            setChromeApi('chrome');

            await sidebarService.handleContextMenuClick({ menuItemId: 'toggle-sidebar' }, { windowId: 10 } as any);

            expect((global.chrome as any).sidePanel.open).toHaveBeenCalledWith({ windowId: 10 });
        });

        it('should return false when sidePanel.open throws', async () => {
            setChromeApi('chrome');
            (global.chrome as any).sidePanel.open.mockRejectedValue(new Error('not allowed'));

            const isOpen = await sidebarService.toggleSidePanel(10);

            expect(isOpen).toBe(false);
        });
    });
});
