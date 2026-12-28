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


type MockFn = ReturnType<typeof vi.fn>;
const asMock = <T>(fn: T): MockFn => fn as unknown as MockFn;

type TestChrome = {
    sidePanel?: { open: MockFn; setOptions: MockFn };
    sidebarAction?: Record<string, unknown>;
    tabs: { query: MockFn; create: MockFn };
};
const testChrome = () => global.chrome as unknown as TestChrome;

describe('sidebarService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sidebarService.clearSidePanelOpenWindows();
        // Default mocks for chrome API
        asMock(chrome.tabs.query).mockResolvedValue([]);
        asMock(chrome.tabs.create).mockResolvedValue({ id: 99 });
        asMock(chrome.tabs.update).mockResolvedValue({});
        asMock(chrome.windows.update).mockResolvedValue({});
        asMock(chrome.storage.sync.get).mockResolvedValue({});
        asMock(chrome.storage.session.get).mockResolvedValue({});
        asMock(chrome.storage.session.set).mockResolvedValue(undefined);
        asMock(chrome.sidePanel.open).mockResolvedValue(undefined);
        asMock(chrome.sidePanel.setOptions).mockResolvedValue(undefined);
        asMock(chrome.contextMenus.create).mockResolvedValue(undefined);
        asMock(chrome.contextMenus.removeAll).mockResolvedValue(undefined);
        asMock(chrome.contextMenus.update).mockResolvedValue(undefined);
    });

    describe('loadSettings', () => {
        it('should return default settings if storage is empty', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({});
            const settings = await sidebarService.loadSettings();
            expect(settings.toolbarClickAction).toBe('toggle-sidebar');
        });

        it('should merge saved settings with defaults', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { theme: 'dark' }
            });
            const settings = await sidebarService.loadSettings();
            expect(settings.theme).toBe('dark');
            expect(settings.toolbarClickAction).toBe('toggle-sidebar'); // Default
        });
    });

    describe('sticky state management', () => {
        it('should get window sticky state', async () => {
            asMock(chrome.storage.session.get).mockResolvedValue({ sidebarStickyState: { 10: true } });
            const state = await sidebarService.getWindowStickyState(10);
            expect(state).toBe(true);
        });

        it('should set window sticky state', async () => {
            asMock(chrome.storage.session.get).mockResolvedValue({ sidebarStickyState: { 5: false } });
            await sidebarService.setWindowStickyState(10, true);
            expect(chrome.storage.session.set).toHaveBeenCalledWith({
                sidebarStickyState: { 5: false, 10: true }
            });
        });

        it('should toggle window sticky state', async () => {
            asMock(chrome.storage.session.get).mockResolvedValue({ sidebarStickyState: { 10: false } });
            const newState = await sidebarService.toggleWindowStickyState(10);
            expect(newState).toBe(true);
            expect(chrome.storage.session.set).toHaveBeenCalledWith({
                sidebarStickyState: { 10: true }
            });
        });
    });

    describe('handleToolbarClick', () => {
        it('should open sidePanel when action is toggle-sidebar', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { toolbarClickAction: 'toggle-sidebar' }
            });
            asMock(chrome.tabs.query).mockResolvedValue([{ id: 1, windowId: 10, url: 'https://example.com' }]);

            await sidebarService.initialize();
            await sidebarService.handleToolbarClick(10);

            expect(chrome.sidePanel.open).toHaveBeenCalledWith({ windowId: 10 });
        });

        it('should open manager page when action is open-manager-page', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { toolbarClickAction: 'open-manager-page', focusExistingTab: false }
            });
            asMock(chrome.tabs.query).mockImplementation((query: any) => {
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
            asMock(chrome.tabs.query).mockResolvedValue([]);
            await sidebarService.openManagerPage();
            expect(chrome.tabs.create).toHaveBeenCalledWith({
                url: expect.stringContaining('index.html')
            });
        });

        it('should focus existing tab if settings allow', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { focusExistingTab: true }
            });
            asMock(chrome.tabs.query).mockResolvedValue([{ id: 101, windowId: 2, url: 'index.html' }]);

            await sidebarService.openManagerPage();

            expect(chrome.tabs.update).toHaveBeenCalledWith(101, { active: true });
            expect(chrome.windows.update).toHaveBeenCalledWith(2, { focused: true });
        });

        it('should pin existing tab when autoPinTabManager is true and tab is not pinned', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { focusExistingTab: true, autoPinTabManager: true }
            });
            asMock(chrome.tabs.query).mockResolvedValue([{ id: 101, windowId: 2, url: 'index.html', pinned: false }]);

            await sidebarService.openManagerPage();

            expect(chrome.tabs.update).toHaveBeenCalledWith(101, { active: true });
            expect(chrome.tabs.update).toHaveBeenCalledWith(101, { pinned: true });
        });

        it('should not pin existing tab when autoPinTabManager is true but tab is already pinned', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { focusExistingTab: true, autoPinTabManager: true }
            });
            asMock(chrome.tabs.query).mockResolvedValue([{ id: 101, windowId: 2, url: 'index.html', pinned: true }]);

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
            await sidebarService.handleContextMenuClick({ menuItemId: 'toggle-sidebar' }, { windowId: 10 } as unknown as chrome.tabs.Tab);
            expect(chrome.sidePanel.open).toHaveBeenCalledWith({ windowId: 10 });
        });

        it('should handle context menu click: updateToolbarClickAction', async () => {
            await sidebarService.handleContextMenuClick({ menuItemId: 'toolbar-click-toggle-sidebar' }, { windowId: 10 } as unknown as chrome.tabs.Tab);
            expect(chrome.storage.sync.set).toHaveBeenCalledWith(expect.objectContaining({
                appearanceSettings: expect.objectContaining({ toolbarClickAction: 'toggle-sidebar' })
            }));
        });

        it('should handle context menu click: open-manager-page and pin tab when autoPinTabManager is true', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { autoPinTabManager: true, focusExistingTab: false }
            });
            asMock(chrome.tabs.query).mockResolvedValue([]);
            asMock(chrome.tabs.create).mockResolvedValue({ id: 123, url: 'index.html', pinned: false });

            await sidebarService.handleContextMenuClick({ menuItemId: 'open-manager-page' }, { windowId: 10 } as unknown as chrome.tabs.Tab);

            expect(chrome.tabs.create).toHaveBeenCalledWith({ url: expect.stringContaining('index.html') });
            expect(chrome.tabs.update).toHaveBeenCalledWith(123, { pinned: true });
        });

        it('should handle context menu click: open-manager-page without pinning when autoPinTabManager is false', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { autoPinTabManager: false, focusExistingTab: false }
            });
            asMock(chrome.tabs.query).mockResolvedValue([]);
            asMock(chrome.tabs.create).mockResolvedValue({ id: 123, url: 'index.html', pinned: false });

            await sidebarService.handleContextMenuClick({ menuItemId: 'open-manager-page' }, { windowId: 10 } as unknown as chrome.tabs.Tab);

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
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { contextMenuSaveLink: false, contextMenuUnsaveLink: false }
            });

            await sidebarService.setupContextMenus();

            expect(chrome.contextMenus.create).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'save-link-to-vault' }));
            expect(chrome.contextMenus.create).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'unsave-link-from-vault' }));
        });

        it('should enable each link context menu item separately', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { contextMenuSaveLink: false, contextMenuUnsaveLink: true }
            });

            await sidebarService.setupContextMenus();

            expect(chrome.contextMenus.create).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'save-link-to-vault' }));
            expect(chrome.contextMenus.create).toHaveBeenCalledWith(expect.objectContaining({ id: 'unsave-link-from-vault' }));
        });

        it('should save the clicked link to the vault', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({ appearanceSettings: { vaultSyncEnabled: false } });
            const saveSpy = vi.spyOn(vaultService, 'saveLinkToVault').mockResolvedValue({ success: true, added: true });

            await sidebarService.handleContextMenuClick(
                { menuItemId: 'save-link-to-vault', linkUrl: 'https://example.com', selectionText: 'Example' },
                undefined
            );

            expect(saveSpy).toHaveBeenCalledWith('https://example.com', 'Example', { syncEnabled: false });
            saveSpy.mockRestore();
        });

        it('should unsave the clicked link from the vault', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({ appearanceSettings: { vaultSyncEnabled: true } });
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
                {} as unknown as chrome.runtime.MessageSender,
                sendResponse
            );

            expect(handled).toBe(true);
            await vi.waitFor(() => expect(chrome.sidePanel.open).toHaveBeenCalledWith({ windowId: 10 }));
            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ success: true, isOpen: true }));
        });

        it('should handle SIDEBAR_GET_STICKY_STATE', async () => {
            const sendResponse = vi.fn();
            asMock(chrome.storage.session.get).mockResolvedValue({ sidebarStickyState: { 10: true } });

            const handled = setupSidebarMessageListener(
                { type: 'SIDEBAR_GET_STICKY_STATE', windowId: 10 },
                {} as unknown as chrome.runtime.MessageSender,
                sendResponse
            );

            expect(handled).toBe(true);
            await new Promise(resolve => setTimeout(resolve, 10));
            expect(sendResponse).toHaveBeenCalledWith({ success: true, isSticky: true });
        });
    });

    describe('window listeners and initialization', () => {
        it('removes sticky state when a window is removed', async () => {
            await sidebarService.setupWindowListeners();
            const listener = (chrome.windows.onRemoved.addListener as ReturnType<typeof vi.fn>).mock.calls[0][0] as (windowId: number) => Promise<void>;
            asMock(chrome.storage.session.get).mockResolvedValue({ sidebarStickyState: { 0: true, 10: true } });

            await listener(10);

            expect(chrome.storage.session.set).toHaveBeenCalledWith({ sidebarStickyState: { 0: true } });
        });

        it('initializes listeners and caches toolbar settings', async () => {
            asMock(chrome.storage.sync.get).mockResolvedValue({
                appearanceSettings: { toolbarClickAction: 'open-manager-page' }
            });

            await sidebarService.initialize();

            expect(chrome.windows.onRemoved.addListener).toHaveBeenCalled();
            expect(chrome.contextMenus.removeAll).toHaveBeenCalled();
            expect(await sidebarService.getToolbarClickAction()).toBe('open-manager-page');
        });
    });

    describe('setupSidebarMessageListener edge cases', () => {
        it('handles SIDEBAR_SET_WINDOW_OPEN', async () => {
            const sendResponse = vi.fn();

            const handled = setupSidebarMessageListener(
                { type: 'SIDEBAR_SET_WINDOW_OPEN', windowId: 4 },
                {} as unknown as chrome.runtime.MessageSender,
                sendResponse
            );

            expect(handled).toBe(true);
            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ success: true, isOpen: true }));
        });

        it('reports a sticky-state error when SIDEBAR_SET_WINDOW_OPEN fails', async () => {
            const sendResponse = vi.fn();
            const spy = vi.spyOn(sidebarService, 'setWindowStickyState').mockRejectedValue(new Error('nope'));

            const handled = setupSidebarMessageListener(
                { type: 'SIDEBAR_SET_WINDOW_OPEN', windowId: 4 },
                {} as unknown as chrome.runtime.MessageSender,
                sendResponse
            );

            expect(handled).toBe(true);
            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({
                success: false,
                isOpen: false,
                error: 'Failed to set sticky state',
            }));
            spy.mockRestore();
        });

        it('handles SIDEBAR_SYNC_REQUEST', async () => {
            const sendResponse = vi.fn();
            asMock(chrome.storage.session.get).mockResolvedValue({ sidebarStickyState: { 5: true } });

            const handled = setupSidebarMessageListener(
                { type: 'SIDEBAR_SYNC_REQUEST', windowId: 5 },
                {} as unknown as chrome.runtime.MessageSender,
                sendResponse
            );

            expect(handled).toBe(true);
            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ success: true, isOpen: true }));
        });

        it('reports a sticky-state error when SIDEBAR_SYNC_REQUEST fails', async () => {
            const sendResponse = vi.fn();
            const spy = vi.spyOn(sidebarService, 'getWindowStickyState').mockRejectedValue(new Error('nope'));

            setupSidebarMessageListener(
                { type: 'SIDEBAR_SYNC_REQUEST', windowId: 5 },
                {} as unknown as chrome.runtime.MessageSender,
                sendResponse
            );

            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({
                success: false,
                isOpen: false,
                error: 'Failed to get sticky state',
            }));
            spy.mockRestore();
        });

        it('handles OPEN_MANAGER_PAGE and reports failures', async () => {
            const sendResponse = vi.fn();
            const openSpy = vi.spyOn(sidebarService, 'openManagerPage').mockResolvedValue(undefined);

            const handled = setupSidebarMessageListener({ type: 'OPEN_MANAGER_PAGE' }, {} as unknown as chrome.runtime.MessageSender, sendResponse);
            expect(handled).toBe(true);
            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ success: true }));

            sendResponse.mockClear();
            openSpy.mockRejectedValue(new Error('failed'));
            setupSidebarMessageListener({ type: 'OPEN_MANAGER_PAGE' }, {} as unknown as chrome.runtime.MessageSender, sendResponse);
            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({
                success: false,
                error: 'Failed to open manager page',
            }));
            openSpy.mockRestore();
        });

        it('uses the last focused window for SIDEBAR_GET_STICKY_STATE without windowId', async () => {
            const sendResponse = vi.fn();
            Object.defineProperty(chrome.windows, 'getLastFocused', {
                configurable: true,
                value: vi.fn().mockResolvedValue({ id: 22 }),
            });
            asMock(chrome.storage.session.get).mockResolvedValue({ sidebarStickyState: { 22: true } });

            const handled = setupSidebarMessageListener({ type: 'SIDEBAR_GET_STICKY_STATE' }, {} as unknown as chrome.runtime.MessageSender, sendResponse);

            expect(handled).toBe(true);
            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ success: true, isSticky: true }));
        });

        it('falls back to the current-window sentinel when the focused window has no id', async () => {
            const sendResponse = vi.fn();
            Object.defineProperty(chrome.windows, 'getLastFocused', {
                configurable: true,
                value: vi.fn().mockResolvedValue({}),
            });
            asMock(chrome.storage.session.get).mockResolvedValue({ sidebarStickyState: { '-2': true } });

            setupSidebarMessageListener({ type: 'SIDEBAR_GET_STICKY_STATE' }, {} as unknown as chrome.runtime.MessageSender, sendResponse);

            await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ success: true, isSticky: true }));
        });

        it('ignores message types without an id and unknown messages', () => {
            const sendResponse = vi.fn();

            expect(setupSidebarMessageListener({ type: 'SIDEBAR_TOGGLE_WINDOW' }, {} as unknown as chrome.runtime.MessageSender, sendResponse)).toBe(false);
            expect(setupSidebarMessageListener({ type: 'SIDEBAR_SET_WINDOW_OPEN' }, {} as unknown as chrome.runtime.MessageSender, sendResponse)).toBe(false);
            expect(setupSidebarMessageListener({ type: 'SIDEBAR_SYNC_REQUEST' }, {} as unknown as chrome.runtime.MessageSender, sendResponse)).toBe(false);
            expect(setupSidebarMessageListener({ type: 'SOMETHING_ELSE' }, {} as unknown as chrome.runtime.MessageSender, sendResponse)).toBe(false);
            expect(sendResponse).not.toHaveBeenCalled();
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
            const custom = { ...originalChrome } as unknown as TestChrome;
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
            global.chrome = custom as unknown as typeof chrome;
        };

        afterEach(() => {
            global.chrome = originalChrome;
            resetSidebarApiCache();
        });

        it('should open sidePanel when API is chrome', async () => {
            setChromeApi('chrome');

            const isOpen = await sidebarService.toggleSidePanel(10);

            expect(isOpen).toBe(true);
            expect(testChrome().sidePanel!.open).toHaveBeenCalledWith({ windowId: 10 });
        });

        it('should fall back to manager page when API is opera', async () => {
            setChromeApi('opera');
            testChrome().tabs.query = vi.fn().mockResolvedValue([]);
            testChrome().tabs.create = vi.fn().mockResolvedValue({ id: 5 });

            const isOpen = await sidebarService.toggleSidePanel(10);

            expect(isOpen).toBe(true);
            expect(testChrome().tabs.create).toHaveBeenCalled();
            expect(testChrome().sidePanel?.open).not.toBeDefined();
        });

        it('should fall back to manager page when API is none', async () => {
            setChromeApi('none');
            testChrome().tabs.query = vi.fn().mockResolvedValue([]);
            testChrome().tabs.create = vi.fn().mockResolvedValue({ id: 6 });

            const isOpen = await sidebarService.toggleSidePanel(10);

            expect(isOpen).toBe(true);
            expect(testChrome().tabs.create).toHaveBeenCalled();
        });

        it('should fall back to manager page from context menu when API is not chrome', async () => {
            setChromeApi('opera');
            testChrome().tabs.query = vi.fn().mockResolvedValue([]);
            testChrome().tabs.create = vi.fn().mockResolvedValue({ id: 7 });

            await sidebarService.handleContextMenuClick({ menuItemId: 'toggle-sidebar' }, { windowId: 10 } as unknown as chrome.tabs.Tab);

            expect(testChrome().tabs.create).toHaveBeenCalled();
        });

        it('should open sidePanel from context menu when API is chrome', async () => {
            setChromeApi('chrome');

            await sidebarService.handleContextMenuClick({ menuItemId: 'toggle-sidebar' }, { windowId: 10 } as unknown as chrome.tabs.Tab);

            expect(testChrome().sidePanel!.open).toHaveBeenCalledWith({ windowId: 10 });
        });

        it('should return false when sidePanel.open throws', async () => {
            setChromeApi('chrome');
            testChrome().sidePanel!.open.mockRejectedValue(new Error('not allowed'));

            const isOpen = await sidebarService.toggleSidePanel(10);

            expect(isOpen).toBe(false);
        });
    });
});
