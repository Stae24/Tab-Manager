import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Tab } from '../../types';
import type { SearchContext } from '../types';

const { tabServiceMock, recordHistoryMock } = vi.hoisted(() => ({
  tabServiceMock: {
    consolidateAndGroupTabs: vi.fn(),
    ungroupTab: vi.fn(),
    getTab: vi.fn(),
    getTabGroup: vi.fn(),
  },
  recordHistoryMock: vi.fn(),
}));

vi.mock('../../services/tabService', () => ({ tabService: tabServiceMock }));
vi.mock('../../store/useStore', () => ({
  useStore: {
    getState: () => ({
      islands: [],
      recordHistory: recordHistoryMock,
    }),
  },
}));

import { executeCommand } from '../commands';

const makeTab = (id: string): Tab => ({
  id,
  title: `Tab ${id}`,
  url: `https://${id}.test`,
  favicon: '',
  active: false,
  discarded: false,
  windowId: 1,
  index: 0,
  groupId: -1,
});

const context: SearchContext = {
  allTabs: [],
  vaultItems: [],
  groups: new Map(),
  scope: 'current',
  duplicateMap: new Map(),
  localPatterns: [],
};

describe('group command', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns success with 0 affected for empty tabs', async () => {
    await expect(executeCommand('group', [], context)).resolves.toEqual({ success: true, affectedCount: 0 });
    expect(tabServiceMock.consolidateAndGroupTabs).not.toHaveBeenCalled();
  });

  it('errors when no valid tab IDs are present', async () => {
    const result = await executeCommand('group', [makeTab('invalid')], context);
    expect(result).toEqual({ success: false, affectedCount: 0, error: 'No valid tab IDs found' });
  });

  it('requires at least two tabs', async () => {
    const result = await executeCommand('group', [makeTab('live-tab-1')], context);
    expect(result).toEqual({ success: false, affectedCount: 0, error: 'Need at least 2 tabs to group' });
  });

  it('groups tabs and returns the grouped count', async () => {
    tabServiceMock.consolidateAndGroupTabs.mockResolvedValue({ groupedCount: 2, groupId: 9 });

    const result = await executeCommand(
      'group',
      [makeTab('live-tab-1'), makeTab('live-tab-2'), makeTab('invalid')],
      context
    );

    expect(tabServiceMock.consolidateAndGroupTabs).toHaveBeenCalledWith([1, 2], { color: 'random' });
    expect(result).toEqual({ success: true, affectedCount: 2 });
  });

  it('returns an error when grouping fails without a result', async () => {
    tabServiceMock.consolidateAndGroupTabs.mockResolvedValue(undefined);

    const result = await executeCommand('group', [makeTab('live-tab-1'), makeTab('live-tab-2')], context);

    expect(result).toEqual({ success: false, affectedCount: 0, error: 'Failed to group tabs' });
  });

  it('returns the thrown error message', async () => {
    tabServiceMock.consolidateAndGroupTabs.mockRejectedValue(new Error('chrome failed'));

    const result = await executeCommand('group', [makeTab('live-tab-1'), makeTab('live-tab-2')], context);

    expect(result).toEqual({ success: false, affectedCount: 0, error: 'chrome failed' });
  });
});

describe('ungroup command', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns success with 0 affected for empty tabs', async () => {
    await expect(executeCommand('ungroup', [], context)).resolves.toEqual({ success: true, affectedCount: 0 });
  });

  it('errors when no valid tab IDs are present', async () => {
    const result = await executeCommand('ungroup', [makeTab('invalid')], context);
    expect(result).toEqual({ success: false, affectedCount: 0, error: 'No valid tab IDs found' });
  });

  it('ungroups valid tabs and reports the affected count', async () => {
    tabServiceMock.ungroupTab.mockResolvedValue(undefined);

    const result = await executeCommand(
      'ungroup',
      [makeTab('live-tab-1'), makeTab('live-tab-2'), makeTab('invalid')],
      context
    );

    expect(tabServiceMock.ungroupTab).toHaveBeenCalledWith([1, 2]);
    expect(result).toEqual({ success: true, affectedCount: 2 });
  });

  it('returns the thrown error message', async () => {
    tabServiceMock.ungroupTab.mockRejectedValue(new Error('ungroup failed'));

    const result = await executeCommand('ungroup', [makeTab('live-tab-1')], context);

    expect(result).toEqual({ success: false, affectedCount: 0, error: 'ungroup failed' });
  });

  it('records ungrouped tabs from other windows using Chrome group info', async () => {
    tabServiceMock.ungroupTab.mockResolvedValue(undefined);
    tabServiceMock.getTab.mockResolvedValue({
      id: 3,
      title: 'Other',
      url: 'https://other.test',
      favIconUrl: '',
      pinned: false,
      mutedInfo: { muted: false },
      discarded: false,
      active: false,
      index: 0,
      windowId: 2,
      groupId: 9,
    });
    tabServiceMock.getTabGroup.mockResolvedValue({
      id: 9,
      title: 'Work',
      color: 'blue',
      collapsed: false,
    });

    const result = await executeCommand('ungroup', [makeTab('live-tab-3')], context);

    expect(result).toEqual({ success: true, affectedCount: 1 });
    expect(recordHistoryMock).toHaveBeenCalledWith(
      {
        type: 'ungroup-tabs',
        payload: {
          tabs: [
            {
              tabId: 3,
              groupKey: 'live-group-9',
              group: { title: 'Work', color: 'blue', collapsed: false },
              groupId: 9,
            },
          ],
        },
      },
      'Ungroup tab',
      { notable: false }
    );
  });
});
