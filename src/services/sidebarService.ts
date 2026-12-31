import { logger } from '../utils/logger';
import { mergeAppearanceSettings, defaultAppearanceSettings } from '../store/utils';
import { detectSidebarApi, getCachedSidebarApi } from '../utils/browser';
import type { SidebarApi } from '../utils/browser';
import { ToolbarClickAction } from '../types/index';
import { vaultService } from './vaultService';

const SIDEBAR_STICKY_STATE_KEY = 'sidebarStickyState';

/**
 * In-memory Set tracking which windows have the Side Panel open.
 * NOTE: This can become stale if the user closes the Side Panel via the browser UI
 * (e.g., right-click on toolbar icon → "Hide Side Panel") without going through
 * our service.
 */
const sidePanelOpenWindows = new Set<number>();
let cachedToolbarClickAction: ToolbarClickAction = 'toggle-sidebar';
let cachedContextMenuSaveLink = true;
let cachedContextMenuUnsaveLink = true;
let contextMenuSetupChain: Promise<void> = Promise.resolve();
let storageListenerRegistered = false;

function resolveSidebarApi(): SidebarApi {
  return getCachedSidebarApi() ?? detectSidebarApi();
}

const getStickyStateStorage = async (): Promise<Record<number, boolean>> => {
  try {
    const result = await chrome.storage.session.get([SIDEBAR_STICKY_STATE_KEY]);
    return (result[SIDEBAR_STICKY_STATE_KEY] as Record<number, boolean>) || {};
  } catch {
    return {} as Record<number, boolean>;
  }
};

const setStickyStateStorage = async (state: Record<number, boolean>): Promise<void> => {
  try {
    await chrome.storage.session.set({ [SIDEBAR_STICKY_STATE_KEY]: state });
  } catch (error) {
    logger.error('SidebarService', 'Failed to persist sticky state:', error);
  }
};

export const sidebarService = {
  async loadSettings() {
    try {
      const result = await chrome.storage.sync.get(['appearanceSettings']);
      return result.appearanceSettings
        ? mergeAppearanceSettings(result.appearanceSettings)
        : defaultAppearanceSettings;
    } catch (error) {
      logger.error('SidebarService', 'Failed to load settings:', error);
      return defaultAppearanceSettings;
    }
  },

  async getWindowStickyState(windowId: number): Promise<boolean> {
    const state = await getStickyStateStorage();
    return state[windowId] ?? false;
  },

  async setWindowStickyState(windowId: number, isOpen: boolean): Promise<void> {
    const state = await getStickyStateStorage();
    state[windowId] = isOpen;
    await setStickyStateStorage(state);
    logger.debug('SidebarService', `Window ${windowId} sticky state:`, isOpen);
  },

  async toggleWindowStickyState(windowId: number): Promise<boolean> {
    const currentState = await this.getWindowStickyState(windowId);
    const newState = !currentState;
    await this.setWindowStickyState(windowId, newState);
    return newState;
  },

  async getToolbarClickAction(): Promise<ToolbarClickAction> {
    const settings = await this.loadSettings();
    return settings.toolbarClickAction;
  },

  async handleToolbarClick(windowId: number, action?: ToolbarClickAction): Promise<void> {
    const effectiveAction = action ?? cachedToolbarClickAction;

    if (effectiveAction === 'open-manager-page') {
      await this.openManagerPage();
      return;
    }

    // Must call toggleSidePanel before any async work (like loadSettings)
    // because Chrome requires sidePanel.open() in the same user gesture context.
    await this.toggleSidePanel(windowId);
  },

  async toggleSidePanel(windowId: number): Promise<boolean> {
    const api = resolveSidebarApi();

    if (api === 'chrome') {
      try {
        if (sidePanelOpenWindows.has(windowId)) {
          logger.info('SidebarService', 'Closing side panel for window', windowId);
          await chrome.sidePanel.setOptions({ enabled: false });
          sidePanelOpenWindows.delete(windowId);
          await chrome.sidePanel.setOptions({ enabled: true });
          return false;
        }
        logger.info('SidebarService', 'Opening side panel for window', windowId);
        await chrome.sidePanel.open({ windowId });
        sidePanelOpenWindows.add(windowId);
        return true;
      } catch (err) {
        logger.error('SidebarService', 'Failed to toggle sidePanel:', err);
        return false;
      }
    }

    // Opera (sidebarAction) and other browsers have no programmatic open/close.
    // Firefox sidebarAction has toggle(); call it so the native sidebar opens.
    const sidebarAction = (chrome as unknown as {
      sidebarAction?: { toggle?: () => Promise<void> | void };
    }).sidebarAction;

    if (typeof sidebarAction?.toggle === 'function') {
      try {
        await sidebarAction.toggle();
        return true;
      } catch (err) {
        logger.error('SidebarService', 'Failed to toggle sidebar:', err);
      }
    }

    // Opera renders the panel via its native sidebar when the user clicks the
    // extension icon; for the toolbar/context-menu toggle we fall back to the
    // manager page so the UI is still reachable.
    logger.info('SidebarService', `Sidebar API '${api}' cannot be toggled programmatically; opening manager page`);
    await this.openManagerPage();
    return true;
  },

  async openManagerPage(): Promise<void> {
    const settings = await this.loadSettings();
    const extensionUrl = chrome.runtime.getURL('index.html');

    logger.debug('SidebarService', 'openManagerPage called with settings:', {
      autoPinTabManager: settings.autoPinTabManager,
      focusExistingTab: settings.focusExistingTab
    });

    if (settings.focusExistingTab) {
      const tabs = await chrome.tabs.query({ url: extensionUrl });
      if (tabs.length > 0 && tabs[0].id !== undefined) {
        logger.debug('SidebarService', 'Focusing existing manager tab:', tabs[0].id);
        await chrome.tabs.update(tabs[0].id, { active: true });
        if (tabs[0].windowId !== undefined) {
          await chrome.windows.update(tabs[0].windowId, { focused: true });
        }
        if (settings.autoPinTabManager && !tabs[0].pinned) {
          logger.debug('SidebarService', 'Pinning existing manager tab:', tabs[0].id);
          await chrome.tabs.update(tabs[0].id, { pinned: true });
        }
        return;
      }
    }

    logger.debug('SidebarService', 'Creating new manager tab');
    const tab = await chrome.tabs.create({ url: extensionUrl });
    logger.debug('SidebarService', 'New tab created:', { id: tab.id, pinned: tab.pinned });

    if (settings.autoPinTabManager && typeof tab.id === 'number') {
      logger.debug('SidebarService', 'Pinning new manager tab:', tab.id);
      try {
        await chrome.tabs.update(tab.id, { pinned: true });
        logger.debug('SidebarService', 'Successfully pinned tab:', tab.id);
      } catch (error) {
        logger.error('SidebarService', 'Failed to pin tab:', error);
      }
    } else {
      logger.debug('SidebarService', 'Skipping pin:', { autoPin: settings.autoPinTabManager, tabId: tab.id, idType: typeof tab.id });
    }
  },

  isManagerPage(url: string | undefined): boolean {
    if (!url) return false;
    const managerUrl = chrome.runtime.getURL('index.html');
    return url === managerUrl || url.startsWith(managerUrl + '?') || url.startsWith(managerUrl + '#');
  },

  async setupWindowListeners(): Promise<void> {
    chrome.windows.onRemoved.addListener((windowId) => {
      void (async () => {
        try {
          sidePanelOpenWindows.delete(windowId);
          const state = await getStickyStateStorage();
          delete state[windowId];
          await setStickyStateStorage(state);
        } catch (error) {
          logger.error('SidebarService', 'Failed to update sticky state after window removal:', error);
        }
      })();
    });

    logger.info('SidebarService', 'Window listeners initialized');
  },

  async setupContextMenus(): Promise<void> {
    const build = async (): Promise<void> => {
      try {
        await chrome.contextMenus.removeAll();

        chrome.contextMenus.create({
          id: 'toggle-sidebar',
          title: 'Toggle Sidebar',
          contexts: ['action']
        });

        chrome.contextMenus.create({
          id: 'open-manager-page',
          title: 'Open Manager Page',
          contexts: ['action']
        });

        chrome.contextMenus.create({
          id: 'toolbar-click-default',
          title: 'Default Click Action',
          contexts: ['action'],
          parentId: undefined
        });

        chrome.contextMenus.create({
          id: 'toolbar-click-toggle-sidebar',
          title: 'Toggle Sidebar',
          contexts: ['action'],
          parentId: 'toolbar-click-default',
          type: 'radio'
        });

        chrome.contextMenus.create({
          id: 'toolbar-click-open-manager',
          title: 'Open Manager Page',
          contexts: ['action'],
          parentId: 'toolbar-click-default',
          type: 'radio'
        });

        const settings = await this.loadSettings();
        cachedToolbarClickAction = settings.toolbarClickAction;
        cachedContextMenuSaveLink = settings.contextMenuSaveLink !== false;
        cachedContextMenuUnsaveLink = settings.contextMenuUnsaveLink !== false;
        const action = settings.toolbarClickAction;
        await chrome.contextMenus.update(
          action === 'toggle-sidebar' ? 'toolbar-click-toggle-sidebar' : 'toolbar-click-open-manager',
          { checked: true }
        );

        if (cachedContextMenuSaveLink) {
          chrome.contextMenus.create({
            id: 'save-link-to-vault',
            title: 'Save Link to Vault',
            contexts: ['link']
          });
        }

        if (cachedContextMenuUnsaveLink) {
          chrome.contextMenus.create({
            id: 'unsave-link-from-vault',
            title: 'Unsave Link from Vault',
            contexts: ['link']
          });
        }

        logger.info('SidebarService', 'Context menus created');
      } catch (error) {
        logger.error('SidebarService', 'Failed to create context menus:', error);
      }
    };

    const run = contextMenuSetupChain.then(build, build);
    contextMenuSetupChain = run.catch(() => undefined);
    return run;
  },

  async handleContextMenuClick(
    info: { menuItemId: string | number; linkUrl?: string; selectionText?: string },
    tab: chrome.tabs.Tab | undefined
  ): Promise<void> {
    if (info.menuItemId === 'save-link-to-vault' || info.menuItemId === 'unsave-link-from-vault') {
      const linkUrl = info.linkUrl?.trim();
      if (!linkUrl) return;

      try {
        const settings = await this.loadSettings();
        const config = { syncEnabled: settings.vaultSyncEnabled };

        if (info.menuItemId === 'save-link-to-vault') {
          const result = await vaultService.saveLinkToVault(linkUrl, info.selectionText, config);
          if (!result.success) {
            logger.error('SidebarService', 'Failed to save link to vault:', result.error);
          } else if (result.added) {
            logger.info('SidebarService', 'Saved link to vault');
          }
        } else {
          const result = await vaultService.unsaveLinkFromVault(linkUrl, config);
          if (!result.success) {
            logger.error('SidebarService', 'Failed to unsave link from vault:', result.error);
          } else if (result.removed) {
            logger.info('SidebarService', `Unsaved ${result.removed} link(s) from vault`);
          }
        }
      } catch (error) {
        logger.error('SidebarService', 'Link context menu action failed:', error);
      }
      return;
    }

    const windowId = tab?.windowId;
    if (windowId === undefined) return;

    switch (info.menuItemId) {
      case 'toggle-sidebar':
        await this.toggleSidePanel(windowId);
        break;

      case 'open-manager-page':
        await this.openManagerPage();
        break;

      case 'toolbar-click-toggle-sidebar':
        await this.updateToolbarClickAction('toggle-sidebar');
        break;

      case 'toolbar-click-open-manager':
        await this.updateToolbarClickAction('open-manager-page');
        break;
    }
  },

  async updateToolbarClickAction(action: ToolbarClickAction): Promise<void> {
    try {
      const result = await chrome.storage.sync.get(['appearanceSettings']);
      const currentSettings = result.appearanceSettings
        ? mergeAppearanceSettings(result.appearanceSettings)
        : defaultAppearanceSettings;

      const newSettings = { ...currentSettings, toolbarClickAction: action };
      await chrome.storage.sync.set({ appearanceSettings: newSettings });
      cachedToolbarClickAction = action;

      await this.setupContextMenus();

      logger.info('SidebarService', 'Toolbar click action updated:', action);
    } catch (error) {
      logger.error('SidebarService', 'Failed to update toolbar click action:', error);
    }
  },

  async initialize(): Promise<void> {
    const settings = await this.loadSettings();
    cachedToolbarClickAction = settings.toolbarClickAction;
    await this.setupWindowListeners();
    await this.setupContextMenus();

    if (!storageListenerRegistered) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'sync' && changes.appearanceSettings?.newValue) {
          const newSettings = mergeAppearanceSettings(changes.appearanceSettings.newValue);
          const toolbarChanged = newSettings.toolbarClickAction !== cachedToolbarClickAction;
          const saveLinkChanged = (newSettings.contextMenuSaveLink !== false) !== cachedContextMenuSaveLink;
          const unsaveLinkChanged = (newSettings.contextMenuUnsaveLink !== false) !== cachedContextMenuUnsaveLink;
          cachedToolbarClickAction = newSettings.toolbarClickAction;
          if (toolbarChanged || saveLinkChanged || unsaveLinkChanged) {
            void sidebarService.setupContextMenus();
          }
        }
      });
      storageListenerRegistered = true;
    }

    logger.info('SidebarService', 'Initialized');
  },

  clearSidePanelOpenWindows(): void {
    sidePanelOpenWindows.clear();
  }
};

export const setupSidebarMessageListener = (
  message: { type: string; windowId?: number },
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response?: { success: boolean; isOpen?: boolean; isSticky?: boolean; error?: string }) => void
): boolean => {
  if (message.type === 'SIDEBAR_TOGGLE_WINDOW') {
    const windowId = message.windowId ?? _sender.tab?.windowId;
    if (windowId !== undefined) {
      sidebarService.toggleSidePanel(windowId).then((isOpen) => {
        sendResponse({ success: true, isOpen });
      }).catch((err: unknown) => {
        logger.error('SidebarService', 'Failed to toggle sidePanel:', err);
        sendResponse({ success: false, isOpen: false, error: 'Failed to toggle sidePanel' });
      });
      return true;
    }
  }

  if (message.type === 'SIDEBAR_SET_WINDOW_OPEN') {
    if (message.windowId !== undefined) {
      sidebarService.setWindowStickyState(message.windowId, true).then(() => {
        sendResponse({ success: true, isOpen: true });
      }).catch((err: unknown) => {
        logger.error('SidebarService', 'Failed to set window sticky state:', err);
        sendResponse({ success: false, isOpen: false, error: 'Failed to set sticky state' });
      });
      return true;
    }
  }

  if (message.type === 'SIDEBAR_SYNC_REQUEST') {
    if (message.windowId !== undefined) {
      sidebarService.getWindowStickyState(message.windowId).then((isOpen) => {
        sendResponse({ success: true, isOpen });
      }).catch((err: unknown) => {
        logger.error('SidebarService', 'Failed to get sticky state:', err);
        sendResponse({ success: false, isOpen: false, error: 'Failed to get sticky state' });
      });
      return true;
    }
  }

  if (message.type === 'OPEN_MANAGER_PAGE') {
    sidebarService.openManagerPage().then(() => {
      sendResponse({ success: true });
    }).catch((err: unknown) => {
      logger.error('SidebarService', 'Failed to open manager page:', err);
      sendResponse({ success: false, error: 'Failed to open manager page' });
    });
    return true;
  }

  if (message.type === 'SIDEBAR_GET_STICKY_STATE') {
    if (message.windowId !== undefined) {
      sidebarService.getWindowStickyState(message.windowId).then((isSticky) => {
        sendResponse({ success: true, isSticky });
      }).catch((err: unknown) => {
        logger.error('SidebarService', 'Failed to get sticky state:', err);
        sendResponse({ success: false, isSticky: false, error: 'Failed to get sticky state' });
      });
      return true;
    }
    chrome.windows.getLastFocused({ populate: false }).then((window) => {
      const activeWindowId = window.id ?? chrome.windows.WINDOW_ID_CURRENT;
      sidebarService.getWindowStickyState(activeWindowId).then((isSticky) => {
        sendResponse({ success: true, isSticky });
      }).catch((err: unknown) => {
        logger.error('SidebarService', 'Failed to get sticky state:', err);
        sendResponse({ success: false, isSticky: false, error: 'Failed to get sticky state' });
      });
    }).catch(() => {
      sendResponse({ success: false, isSticky: false, error: 'Failed to get focused window' });
    });
    return true;
  }

  return false;
};
