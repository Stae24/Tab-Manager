import { AppearanceSettings } from './types';
import type { HotkeyBinding } from './types';
import { matchesHotkey, DEFAULT_SIDEBAR_TOGGLE_HOTKEY, DEFAULT_MANAGER_PAGE_HOTKEY } from './utils/hotkeys';
import { logger } from './utils/logger';

export type { HotkeyBinding };
export { matchesHotkey };

export interface SidebarSettings {
  sidebarToggleHotkey: HotkeyBinding;
  managerPageHotkey: HotkeyBinding;
}

export const settings: SidebarSettings = {
  sidebarToggleHotkey: { ...DEFAULT_SIDEBAR_TOGGLE_HOTKEY },
  managerPageHotkey: { ...DEFAULT_MANAGER_PAGE_HOTKEY }
};

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
};

export const handleKeyDown = (event: KeyboardEvent): void => {
  if (event.isComposing || isEditableTarget(event.target)) return;

  if (matchesHotkey(event, settings.sidebarToggleHotkey)) {
    event.preventDefault();
    chrome.runtime.sendMessage({
      type: 'SIDEBAR_TOGGLE_WINDOW'
    }).catch((err) => { logger.debug('ContentScript', 'sendMessage SIDEBAR_TOGGLE_WINDOW failed:', err); });
    return;
  }

  if (matchesHotkey(event, settings.managerPageHotkey)) {
    event.preventDefault();
    chrome.runtime.sendMessage({
      type: 'OPEN_MANAGER_PAGE'
    }).catch((err) => { logger.debug('ContentScript', 'sendMessage OPEN_MANAGER_PAGE failed:', err); });
  }
};

export const isRestrictedPage = (): boolean => {
  const url = window.location.href;
  const managerUrl = chrome.runtime.getURL('index.html');
  return url.startsWith(managerUrl) || url.startsWith('chrome://') || url.startsWith('about:');
};

export const initialize = (): void => {
  if (isRestrictedPage()) {
    return;
  }

  // Synchronize hotkeys from storage
  chrome.storage.sync.get(['appearanceSettings']).then((result: { appearanceSettings?: AppearanceSettings }) => {
    if (result.appearanceSettings) {
      if (result.appearanceSettings.sidebarToggleHotkey) {
        settings.sidebarToggleHotkey = result.appearanceSettings.sidebarToggleHotkey;
      }
      if (result.appearanceSettings.managerPageHotkey) {
        settings.managerPageHotkey = result.appearanceSettings.managerPageHotkey;
      }
    }
  }).catch(() => { });

  // Keep hotkeys in sync with settings changes
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync') return;
    const newSettings = changes.appearanceSettings?.newValue as AppearanceSettings | undefined;
    if (!newSettings) return;
    if (newSettings.sidebarToggleHotkey) {
      settings.sidebarToggleHotkey = newSettings.sidebarToggleHotkey;
    }
    if (newSettings.managerPageHotkey) {
      settings.managerPageHotkey = newSettings.managerPageHotkey;
    }
  });

  document.addEventListener('keydown', handleKeyDown);
};

// Auto-initialize by default
if (typeof process === 'undefined' || process.env.NODE_ENV !== 'test') {
  initialize();
}
