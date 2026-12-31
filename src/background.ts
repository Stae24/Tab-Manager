import { ISLAND_CREATION_REFRESH_DELAY_MS, REFRESH_UI_DELAY_MS } from './constants';
import { quotaService } from './services/quotaService';
import { sidebarService, setupSidebarMessageListener } from './services/sidebarService';
import { tabService } from './services/tabService';
import { storageService } from './services/storageService';

const testServices = { tabService, storageService };
(globalThis as unknown as { __tabManagerServices?: typeof testServices }).__tabManagerServices = testServices;
import { mergeAppearanceSettings, defaultAppearanceSettings } from './store/utils';
import { logger } from './utils/logger';

chrome.action.onClicked.addListener((tab) => {
  void (async () => {
    try {
      await sidebarService.handleToolbarClick(tab.windowId);
    } catch (error) {
      logger.error('Background', 'Error in action.onClicked listener:', error);
    }
  })();
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'toggle-island-manager') return;
  logger.debug('Background', 'Keyboard shortcut triggered: toggle-island-manager');
  void (async () => {
    try {
      // sidePanel.open() is not allowed from commands.onCommand (requires user gesture),
      // so always open as a manager page tab when triggered via keyboard shortcut.
      await sidebarService.openManagerPage();
    } catch (error) {
      logger.error('Background', 'Error in commands.onCommand listener:', error);
    }
  })();
});

void (async () => {
  try {
    const orphanedCount = await quotaService.cleanupOrphanedChunks();
    if (orphanedCount > 0) {
      logger.info('Background', `Cleaned up ${orphanedCount} orphaned vault chunks`);
    }

    await sidebarService.initialize();
  } catch (error) {
    logger.error('Background', 'Cleanup failed:', error);
  }
})();

chrome.tabs.onCreated.addListener(() => notifyUI());
chrome.tabs.onRemoved.addListener(() => notifyUI());
chrome.tabs.onUpdated.addListener(() => notifyUI());
chrome.tabs.onMoved.addListener((tabId, moveInfo) => {
  chrome.runtime.sendMessage({
    type: 'TAB_MOVED',
    tabId: tabId,
    fromIndex: moveInfo.fromIndex,
    toIndex: moveInfo.toIndex
  }).catch(() => { });
  notifyUI();
});

chrome.tabGroups.onCreated.addListener(() => notifyUI());
chrome.tabGroups.onUpdated.addListener(() => notifyUI());
chrome.tabGroups.onRemoved.addListener(() => notifyUI());
chrome.tabGroups.onMoved.addListener((group) => {
  chrome.runtime.sendMessage({
    type: 'GROUP_MOVED',
    groupId: group.id
  }).catch(() => { });
  notifyUI();
});

let islandCreationInProgress = false;

function notifyUI() {
  if (islandCreationInProgress) {
    setTimeout(() => {
      if (!islandCreationInProgress) {
        chrome.runtime.sendMessage({ type: 'REFRESH_TABS' }).catch(() => { });
      }
    }, ISLAND_CREATION_REFRESH_DELAY_MS);
    return;
  }
  chrome.runtime.sendMessage({ type: 'REFRESH_TABS' }).catch(() => { });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void (async () => {
    try {
      await sidebarService.handleContextMenuClick(info, tab);
    } catch (error) {
      logger.error('Background', 'Error in contextMenus.onClicked listener:', error);
    }
  })();
});

export function messageListener(
  message: { type: string; tabId?: number; windowId?: number; settings?: unknown },
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: { success: boolean; isOpen?: boolean }) => void
) {
  const sidebarResponse = setupSidebarMessageListener(message, sender, sendResponse);
  if (sidebarResponse) {
    return true;
  }

  if (message.type === 'START_ISLAND_CREATION') {
    islandCreationInProgress = true;
    sendResponse({ success: true });
    return false;
  }

  if (message.type === 'END_ISLAND_CREATION') {
    islandCreationInProgress = false;
    setTimeout(() => notifyUI(), REFRESH_UI_DELAY_MS);
    sendResponse({ success: true });
    return false;
  }

  if (message.type === 'FREEZE_TAB') {
    const tabId = message.tabId;
    if (tabId === undefined) {
      sendResponse({ success: false });
      return false;
    }
    void (async () => {
      try {
        await chrome.tabs.get(tabId);
        const discardedTab = await chrome.tabs.discard(tabId);
        sendResponse({ success: !!discardedTab });
      } catch (error) {
        logger.error('[background] FREEZE_TAB: Failed to discard tab:', tabId, error);
        sendResponse({ success: false });
      }
    })();
    return true;
  }

  if (message.type === 'SIDEBAR_SETTINGS_UPDATE' && message.settings) {
    void (async () => {
      try {
        const result = await chrome.storage.sync.get(['appearanceSettings']);
        const currentSettings = result.appearanceSettings
          ? mergeAppearanceSettings(result.appearanceSettings)
          : defaultAppearanceSettings;

        const newSettings = {
          ...currentSettings,
          ...(message.settings as Partial<typeof currentSettings>)
        };
        await chrome.storage.sync.set({ appearanceSettings: newSettings });
        sendResponse({ success: true });
      } catch {
        sendResponse({ success: false });
      }
    })();
    return true;
  }

  return false;
}

chrome.runtime.onMessage.addListener(messageListener);

chrome.runtime.onSuspend.addListener(() => {
  chrome.runtime.onMessage.removeListener(messageListener);
});
