import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { TransferItem, TransferRestoreSettings } from '../../utils/transferFormat';

const { tabServiceMock, loggerMock } = vi.hoisted(() => ({
  tabServiceMock: {
    getCurrentWindowId: vi.fn(),
    createTab: vi.fn(),
    createIsland: vi.fn(),
    createWindowWithUrl: vi.fn(),
    pinTab: vi.fn(),
    muteTab: vi.fn(),
    discardTabWhenReady: vi.fn(),
    updateTabGroupCollapse: vi.fn(),
  },
  loggerMock: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../tabService', () => ({ tabService: tabServiceMock }));
vi.mock('../../utils/logger', () => ({ logger: loggerMock }));

import { transferService } from '../transferService';

const settings: TransferRestoreSettings = {
  restorePinnedState: true,
  restoreMutedState: true,
  restoreFrozenState: true,
};

let nextTabId = 100;

describe('transferService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nextTabId = 100;
    tabServiceMock.createTab.mockImplementation(async () => ({ id: nextTabId++ }));
    tabServiceMock.createIsland.mockResolvedValue(55);
    tabServiceMock.updateTabGroupCollapse.mockResolvedValue(true);
    tabServiceMock.pinTab.mockResolvedValue(undefined);
    tabServiceMock.muteTab.mockResolvedValue(undefined);
    tabServiceMock.discardTabWhenReady.mockResolvedValue(true);
    tabServiceMock.createWindowWithUrl.mockResolvedValue({ windowId: 7, tabId: 70 });
  });

  it('delegates captureCurrentWindowId to tabService', async () => {
    tabServiceMock.getCurrentWindowId.mockResolvedValue(3);

    await expect(transferService.captureCurrentWindowId()).resolves.toBe(3);
  });

  it('returns an error when there are no restorable tabs', async () => {
    const result = await transferService.importToWindow(
      [{ title: 'Settings', url: 'chrome://settings' }],
      { destination: 'current-window', windowId: 1, settings }
    );

    expect(result.addedTabs).toBe(0);
    expect(result.issues).toEqual(['No tabs in this import can be opened in a browser window.']);
    expect(tabServiceMock.createTab).not.toHaveBeenCalled();
  });

  it('rejects an unavailable current window', async () => {
    const result = await transferService.importToWindow(
      [{ title: 'Example', url: 'https://example.com' }],
      { destination: 'current-window', windowId: null, settings }
    );

    expect(result.issues).toEqual(['The current browser window is no longer available.']);
    expect(tabServiceMock.createTab).not.toHaveBeenCalled();
  });

  it('returns an error when a new window cannot be created', async () => {
    tabServiceMock.createWindowWithUrl.mockResolvedValue(null);

    const result = await transferService.importToWindow(
      [{ title: 'Example', url: 'https://example.com' }],
      { destination: 'new-window', settings }
    );

    expect(result.issues).toEqual(['A new browser window could not be created.']);
  });

  it('opens tabs and groups with restore hints in the current window', async () => {
    const items: TransferItem[] = [
      { title: 'Standalone', url: 'https://standalone.test', muted: true },
      {
        title: 'Docs',
        color: 'blue',
        collapsed: true,
        tabs: [
          { title: 'One', url: 'https://one.test', pinned: true },
          { title: 'Two', url: 'https://two.test', discarded: true },
        ],
      },
    ];

    const result = await transferService.importToWindow(items, {
      destination: 'current-window',
      windowId: 12,
      settings,
    });

    expect(result).toEqual({
      windowId: 12,
      addedTabs: 3,
      addedGroups: 1,
      plannedTabs: 3,
      plannedGroups: 1,
      skippedUnsupportedTabs: 0,
      skippedGroups: 0,
      extractedPinnedTabs: 1,
      partial: false,
      issues: [],
    });

    expect(tabServiceMock.createTab).toHaveBeenCalledWith({
      windowId: 12,
      url: 'https://standalone.test',
      active: false,
      pinned: false,
    });
    expect(tabServiceMock.muteTab).toHaveBeenCalledWith(100);
    expect(tabServiceMock.createTab).toHaveBeenNthCalledWith(2, {
      windowId: 12,
      url: 'https://one.test',
      active: false,
      pinned: true,
    });
    expect(tabServiceMock.createIsland).toHaveBeenCalledWith([102], 'Docs', 'blue', 12);
    expect(tabServiceMock.updateTabGroupCollapse).toHaveBeenCalledWith(55, true);
    expect(tabServiceMock.discardTabWhenReady).toHaveBeenCalledWith(102);
    expect(tabServiceMock.createIsland.mock.invocationCallOrder[0]).toBeLessThan(
      tabServiceMock.discardTabWhenReady.mock.invocationCallOrder[0]
    );
    expect(tabServiceMock.updateTabGroupCollapse.mock.invocationCallOrder[0]).toBeLessThan(
      tabServiceMock.discardTabWhenReady.mock.invocationCallOrder[0]
    );
  });

  it('seeds a new window with the first tab instead of opening it twice', async () => {
    const items: TransferItem[] = [
      {
        title: 'Group',
        color: 'red',
        tabs: [
          { title: 'First', url: 'https://first.test' },
          { title: 'Second', url: 'https://second.test' },
        ],
      },
    ];

    const result = await transferService.importToWindow(items, {
      destination: 'new-window',
      settings,
    });

    expect(tabServiceMock.createWindowWithUrl).toHaveBeenCalledWith('https://first.test');
    expect(result.windowId).toBe(7);
    expect(result.addedTabs).toBe(2);
    expect(result.addedGroups).toBe(1);
    expect(tabServiceMock.createIsland).toHaveBeenCalledWith([70, 100], 'Group', 'red', 7);
  });

  it('reports a pin failure for the seeded tab of a new window', async () => {
    tabServiceMock.pinTab.mockRejectedValueOnce(new Error('pin failed'));

    const result = await transferService.importToWindow(
      [{ title: 'Seed', url: 'https://seed.test', pinned: true }],
      { destination: 'new-window', settings }
    );

    expect(tabServiceMock.pinTab).toHaveBeenCalledWith(70);
    expect(result.addedTabs).toBe(1);
    expect(result.issues).toEqual(['1 tab could not be pinned.']);
  });

  it('reports partial failures for tabs, groups, hints, and discards', async () => {
    tabServiceMock.createTab
      .mockResolvedValueOnce({ id: 100 })
      .mockRejectedValueOnce(new Error('tab failed'));
    tabServiceMock.muteTab.mockRejectedValueOnce(new Error('mute failed'));
    tabServiceMock.discardTabWhenReady.mockResolvedValueOnce(false);
    tabServiceMock.createIsland.mockRejectedValueOnce(new Error('group failed'));
    tabServiceMock.updateTabGroupCollapse.mockResolvedValueOnce(false);

    const result = await transferService.importToWindow(
      [
        { title: 'Broken', url: 'https://broken.test', muted: true, discarded: true },
        { title: 'Works', url: 'https://works.test' },
        {
          title: 'Group',
          color: 'green',
          tabs: [{ title: 'G1', url: 'https://g1.test' }],
        },
      ],
      { destination: 'current-window', windowId: 1, settings }
    );

    expect(result.addedTabs).toBe(2);
    expect(result.addedGroups).toBe(0);
    expect(result.partial).toBe(true);
    expect(result.issues).toEqual([
      '1 tab could not be opened and was skipped.',
      '1 group could not be created; its tabs were left ungrouped.',
      '1 tab could not be muted.',
      '1 tab could not be discarded.',
    ]);
  });

  it('reports collapse failures when the group is created but cannot be collapsed', async () => {
    tabServiceMock.updateTabGroupCollapse.mockResolvedValue(false);

    const result = await transferService.importToWindow(
      [
        {
          title: 'Collapsed',
          color: 'purple',
          collapsed: true,
          tabs: [{ title: 'G1', url: 'https://g1.test' }],
        },
      ],
      { destination: 'current-window', windowId: 1, settings }
    );

    expect(result.addedGroups).toBe(1);
    expect(result.issues).toContain('1 group could not be collapsed.');
  });

  it('counts a failed tab creation as a skipped tab', async () => {
    tabServiceMock.createTab.mockResolvedValueOnce({});

    const result = await transferService.importToWindow(
      [{ title: 'No Id', url: 'https://no-id.test' }],
      { destination: 'current-window', windowId: 1, settings }
    );

    expect(result.addedTabs).toBe(0);
    expect(result.partial).toBe(true);
    expect(result.issues).toEqual(['1 tab could not be opened and was skipped.']);
  });
});
