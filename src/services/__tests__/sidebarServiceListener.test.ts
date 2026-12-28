import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockLogger, mockSettingsUtils } = vi.hoisted(() => ({
  mockLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  mockSettingsUtils: {
    mergeAppearanceSettings: vi.fn((settings?: Record<string, unknown>) => ({
      toolbarClickAction: 'toggle-sidebar',
      focusExistingTab: true,
      ...settings,
    })),
    defaultAppearanceSettings: {
      toolbarClickAction: 'toggle-sidebar',
      focusExistingTab: true,
    },
  },
}));

vi.mock('../../utils/logger', () => ({ logger: mockLogger, setDebugMode: vi.fn() }));
vi.mock('../../store/utils', () => mockSettingsUtils);

import { sidebarService } from '../sidebarService';

type ChangeListener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => void;


type MockFn = ReturnType<typeof vi.fn>;
const asMock = <T>(fn: T): MockFn => fn as unknown as MockFn;

describe('sidebarService storage listener', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    asMock(chrome.storage.sync.get).mockResolvedValue({
      appearanceSettings: { toolbarClickAction: 'open-manager-page' },
    });
    asMock(chrome.storage.session.get).mockResolvedValue({});
    asMock(chrome.storage.session.set).mockResolvedValue(undefined);
    asMock(chrome.contextMenus.create).mockResolvedValue(undefined);
    asMock(chrome.contextMenus.removeAll).mockResolvedValue(undefined);
    asMock(chrome.contextMenus.update).mockResolvedValue(undefined);
    Object.defineProperty(chrome.windows, 'onRemoved', {
      configurable: true,
      value: { addListener: vi.fn(), removeListener: vi.fn() },
    });
  });

  it('registers one storage listener and refreshes context menus when menu-related settings change', async () => {
    await sidebarService.initialize();
    await sidebarService.initialize();

    const addListener = chrome.storage.onChanged.addListener as ReturnType<typeof vi.fn>;
    expect(addListener).toHaveBeenCalledTimes(1);
    const listener = addListener.mock.calls[0][0] as ChangeListener;
    const setupMenus = vi.spyOn(sidebarService, 'setupContextMenus').mockResolvedValue(undefined);

    listener({ appearanceSettings: { newValue: { toolbarClickAction: 'toggle-sidebar' } } }, 'sync');
    expect(setupMenus).toHaveBeenCalledTimes(1);

    setupMenus.mockClear();
    listener({ appearanceSettings: { newValue: { toolbarClickAction: 'toggle-sidebar' } } }, 'sync');
    expect(setupMenus).not.toHaveBeenCalled();

    listener({ appearanceSettings: { newValue: { contextMenuSaveLink: false } } }, 'sync');
    expect(setupMenus).toHaveBeenCalledTimes(1);

    setupMenus.mockClear();
    listener({ appearanceSettings: { newValue: { contextMenuSaveLink: false, contextMenuUnsaveLink: false } } }, 'sync');
    expect(setupMenus).toHaveBeenCalledTimes(1);

    setupMenus.mockClear();
    listener({ appearanceSettings: { newValue: { toolbarClickAction: 'toggle-sidebar' } } }, 'local');
    listener({ other: { newValue: {} } }, 'sync');
    expect(setupMenus).not.toHaveBeenCalled();

    setupMenus.mockRestore();
  });
});
