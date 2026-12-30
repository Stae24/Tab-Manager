import type { HotkeyBinding } from '../types/index';

export const matchesHotkey = (event: KeyboardEvent, binding: HotkeyBinding): boolean => {
  if (event.code !== binding.code) return false;

  const wantCtrl = binding.ctrl;
  const wantMeta = binding.meta;

  let primaryMatches: boolean;
  if (wantCtrl && wantMeta) {
    // "Primary modifier": either Ctrl (Linux/Windows) or Cmd (Mac)
    primaryMatches = event.ctrlKey || event.metaKey;
  } else if (wantCtrl) {
    primaryMatches = event.ctrlKey && !event.metaKey;
  } else if (wantMeta) {
    primaryMatches = event.metaKey && !event.ctrlKey;
  } else {
    primaryMatches = !event.ctrlKey && !event.metaKey;
  }

  return primaryMatches && event.altKey === binding.alt && event.shiftKey === binding.shift;
};

export const DEFAULT_SIDEBAR_TOGGLE_HOTKEY: HotkeyBinding = {
  code: 'Space', ctrl: true, meta: true, alt: false, shift: true
};

export const DEFAULT_MANAGER_PAGE_HOTKEY: HotkeyBinding = {
  code: 'KeyM', ctrl: false, meta: false, alt: true, shift: true
};

export const normalizeHotkeyFromEvent = (event: KeyboardEvent): HotkeyBinding => {
  const primaryModifier = event.ctrlKey || event.metaKey;
  return {
    code: event.code,
    // A recorded primary modifier works as Ctrl on Windows/Linux and Cmd on Mac.
    ctrl: primaryModifier,
    meta: primaryModifier,
    alt: event.altKey,
    shift: event.shiftKey,
  };
};

export const formatHotkey = (binding: HotkeyBinding): string => {
  const ua = typeof navigator !== 'undefined' ? navigator : null;
  const isMac = ua && ('userAgentData' in ua
    ? (ua as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform?.toLowerCase().startsWith('mac')
    : ua.platform?.startsWith('Mac'));
  const parts: string[] = [];

  if (binding.ctrl || binding.meta) {
    parts.push(isMac ? '⌘' : 'Ctrl');
  }
  if (binding.alt) {
    parts.push(isMac ? '⌥' : 'Alt');
  }
  if (binding.shift) {
    parts.push(isMac ? '⇧' : 'Shift');
  }

  const keyMap: Record<string, string> = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Space: 'Space', Backspace: '⌫', Enter: '↵', Escape: 'Esc',
  };
  const code = binding.code;
  let key = keyMap[code];
  if (!key) {
    if (code.startsWith('Key')) key = code.slice(3);
    else if (code.startsWith('Digit')) key = code.slice(5);
    else key = code;
  }
  parts.push(key);

  return parts.join('+');
};

export const isValidHotkey = (binding: HotkeyBinding): boolean => {
  if (!binding.code) return false;
  return binding.ctrl || binding.meta || binding.alt || binding.shift;
};

export const hotkeysEqual = (a: HotkeyBinding, b: HotkeyBinding): boolean =>
  a.code === b.code && a.ctrl === b.ctrl && a.meta === b.meta && a.alt === b.alt && a.shift === b.shift;

export const hasDuplicateHotkey = (hotkey: HotkeyBinding, list: HotkeyBinding[]): boolean =>
  list.some((h) => hotkeysEqual(h, hotkey));
