import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handleKeyDown, settings, matchesHotkey, isRestrictedPage, initialize } from '../contentScript';
import { DEFAULT_MANAGER_PAGE_HOTKEY, DEFAULT_SIDEBAR_TOGGLE_HOTKEY } from '../utils/hotkeys';
import { logger } from '../utils/logger';

describe('contentScript', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Default settings
        settings.sidebarToggleHotkey = { ...DEFAULT_SIDEBAR_TOGGLE_HOTKEY };
        settings.managerPageHotkey = { ...DEFAULT_MANAGER_PAGE_HOTKEY };
    });

    describe('matchesHotkey', () => {
        it('should match valid hotkey', () => {
            const event = new KeyboardEvent('keydown', {
                code: 'Space',
                ctrlKey: true,
                metaKey: true,
                shiftKey: true,
                altKey: false
            });
            expect(matchesHotkey(event, settings.sidebarToggleHotkey)).toBe(true);
        });

        it('should not match invalid hotkey', () => {
            const event = new KeyboardEvent('keydown', {
                code: 'KeyA',
                ctrlKey: true,
                metaKey: true,
                shiftKey: true,
                altKey: false
            });
            expect(matchesHotkey(event, settings.sidebarToggleHotkey)).toBe(false);
        });
    });

    describe('handleKeyDown', () => {
        it('should send SIDEBAR_TOGGLE_WINDOW for sidebar hotkey', () => {
            const event = new KeyboardEvent('keydown', {
                code: 'Space',
                ctrlKey: true,
                metaKey: true,
                shiftKey: true,
                altKey: false
            });
            const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

            handleKeyDown(event);

            expect(preventDefaultSpy).toHaveBeenCalled();
            expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
                type: 'SIDEBAR_TOGGLE_WINDOW'
            });
        });

        it('should send OPEN_MANAGER_PAGE for manager hotkey', () => {
            const event = new KeyboardEvent('keydown', {
                code: 'KeyM',
                ctrlKey: false,
                metaKey: false,
                shiftKey: true,
                altKey: true
            });
            const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

            handleKeyDown(event);

            expect(preventDefaultSpy).toHaveBeenCalled();
            expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
                type: 'OPEN_MANAGER_PAGE'
            });
        });

        it('should do nothing for other keys', () => {
            const event = new KeyboardEvent('keydown', {
                code: 'KeyX'
            });
            const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

            handleKeyDown(event);

            expect(preventDefaultSpy).not.toHaveBeenCalled();
            expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
        });

        it.each(['INPUT', 'TEXTAREA', 'SELECT'])('does not fire while typing in a %s', (tagName) => {
            const input = document.createElement(tagName);
            document.body.appendChild(input);
            const event = new KeyboardEvent('keydown', {
                code: 'KeyM',
                ctrlKey: false,
                shiftKey: true,
                altKey: true,
                bubbles: true,
            });
            input.dispatchEvent(event);

            expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
            input.remove();
        });

        it('does not fire while typing in a contenteditable element', () => {
            const editor = document.createElement('div');
            editor.contentEditable = 'true';
            document.body.appendChild(editor);
            const event = new KeyboardEvent('keydown', {
                code: 'Space',
                ctrlKey: true,
                shiftKey: true,
                altKey: false,
                bubbles: true,
            });
            editor.dispatchEvent(event);

            expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
            editor.remove();
        });
    });

    describe('isRestrictedPage', () => {
        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it('should identify chrome:// settings as restricted', () => {
            vi.stubGlobal('location', { href: 'chrome://settings' });
            expect(isRestrictedPage()).toBe(true);
        });

        it('should identify the manager page as restricted', () => {
            vi.stubGlobal('location', { href: 'chrome-extension://abc123/index.html' });
            expect(isRestrictedPage()).toBe(true);
        });

        it('should identify about: pages as restricted', () => {
            vi.stubGlobal('location', { href: 'about:blank' });
            expect(isRestrictedPage()).toBe(true);
        });

        it('should not identify https://google.com as restricted', () => {
            vi.stubGlobal('location', { href: 'https://google.com' });
            expect(isRestrictedPage()).toBe(false);
        });
    });

    describe('initialize', () => {
        afterEach(() => {
            vi.unstubAllGlobals();
            vi.restoreAllMocks();
        });

        it('does nothing on restricted pages', () => {
            vi.stubGlobal('location', { href: 'chrome://settings' });
            const addDocumentListener = vi.spyOn(document, 'addEventListener');

            initialize();

            expect(chrome.storage.sync.get).not.toHaveBeenCalled();
            expect(chrome.storage.onChanged.addListener).not.toHaveBeenCalled();
            expect(addDocumentListener).not.toHaveBeenCalledWith('keydown', expect.any(Function));
        });

        it('loads hotkeys from storage, listens for changes, and binds keydown', async () => {
            vi.stubGlobal('location', { href: 'https://example.com' });
            const storedSidebarHotkey = { code: 'KeyS', ctrl: true, meta: false, alt: false, shift: true };
            const storedManagerHotkey = { code: 'KeyK', ctrl: true, meta: false, alt: false, shift: true };
            (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
                appearanceSettings: {
                    sidebarToggleHotkey: storedSidebarHotkey,
                    managerPageHotkey: storedManagerHotkey,
                },
            });
            const addDocumentListener = vi.spyOn(document, 'addEventListener');

            initialize();

            expect(chrome.storage.sync.get).toHaveBeenCalledWith(['appearanceSettings']);
            expect(chrome.storage.onChanged.addListener).toHaveBeenCalledTimes(1);
            expect(addDocumentListener).toHaveBeenCalledWith('keydown', handleKeyDown);
            await vi.waitFor(() => {
                expect(settings.sidebarToggleHotkey).toEqual(storedSidebarHotkey);
            });
            expect(settings.managerPageHotkey).toEqual(storedManagerHotkey);
        });

        it('keeps hotkeys in sync when settings change in sync storage', async () => {
            vi.stubGlobal('location', { href: 'https://example.com' });
            (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockResolvedValueOnce({});
            initialize();
            const listener = (chrome.storage.onChanged.addListener as ReturnType<typeof vi.fn>).mock.calls[0][0] as (
                changes: Record<string, { newValue?: unknown }>,
                areaName: string
            ) => void;

            const newSidebar = { code: 'KeyH', ctrl: true, meta: false, alt: true, shift: false };
            const newManager = { code: 'KeyG', ctrl: true, meta: false, alt: true, shift: false };
            listener(
                {
                    appearanceSettings: {
                        newValue: { sidebarToggleHotkey: newSidebar, managerPageHotkey: newManager },
                    },
                },
                'sync'
            );
            expect(settings.sidebarToggleHotkey).toEqual(newSidebar);
            expect(settings.managerPageHotkey).toEqual(newManager);

            settings.sidebarToggleHotkey = { code: 'Space', ctrl: true, meta: true, alt: false, shift: true };
            listener({ appearanceSettings: { newValue: { sidebarToggleHotkey: newSidebar } } }, 'local');
            listener({ other: { newValue: { sidebarToggleHotkey: newSidebar } } }, 'sync');
            expect(settings.sidebarToggleHotkey.code).toBe('Space');
        });

        it('ignores storage read failures', async () => {
            vi.stubGlobal('location', { href: 'https://example.com' });
            (chrome.storage.sync.get as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('storage failed'));

            expect(() => initialize()).not.toThrow();
            await Promise.resolve();
            expect(settings.sidebarToggleHotkey.code).toBe('Space');
        });
    });

    describe('sendMessage failures', () => {
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('does not surface rejected hotkey messages', async () => {
            const debugSpy = vi.spyOn(logger, 'debug').mockImplementation(() => {});
            (chrome.runtime.sendMessage as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('closed'));

            handleKeyDown(new KeyboardEvent('keydown', {
                code: 'Space',
                ctrlKey: true,
                metaKey: true,
                shiftKey: true,
                altKey: false,
            }));

            await vi.waitFor(() => {
                expect(debugSpy).toHaveBeenCalled();
            });
        });
    });
});
