import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseQuery } from '../parser';
import { searchAndExecute } from '../engine';

describe('parser edge cases', () => {
  it('keeps only one bang of the same type', () => {
    const parsed = parseQuery('!audio !audio');
    expect(parsed.bangs).toHaveLength(1);
    expect(parsed.bangs[0]).toMatchObject({ type: 'audio', negated: false });
  });

  it('lets the last negated bang win', () => {
    const parsed = parseQuery('!frozen -!frozen');
    expect(parsed.bangs).toHaveLength(1);
    expect(parsed.bangs[0]).toMatchObject({ type: 'frozen', negated: true });
  });

  it('lets the last positive bang win', () => {
    const parsed = parseQuery('-!frozen !frozen');
    expect(parsed.bangs).toHaveLength(1);
    expect(parsed.bangs[0]).toMatchObject({ type: 'frozen', negated: false });
  });
});

interface AsyncMock {
  mockResolvedValue: (value: unknown) => unknown;
}

const tabsQueryMock = chrome.tabs.query as unknown as AsyncMock;
const tabGroupsQueryMock = chrome.tabGroups.query as unknown as AsyncMock;
const tabsRemoveMock = chrome.tabs.remove as unknown as AsyncMock;

describe('searchAndExecute edge cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tabsQueryMock.mockResolvedValue([
      {
        id: 1,
        title: 'Other Tab',
        url: 'https://other.test/',
        windowId: 1,
        index: 0,
        groupId: -1,
      } as unknown as chrome.tabs.Tab,
    ]);
    tabGroupsQueryMock.mockResolvedValue([]);
    tabsRemoveMock.mockResolvedValue(undefined);
  });

  it('does not act on unrelated tabs when a filtered query matches nothing', async () => {
    const result = await searchAndExecute('nomatchterm /delete');
    expect(result.results).toHaveLength(0);
    expect(result.commandResults).toBeUndefined();
    expect(chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it('runs a command-only query on all tabs', async () => {
    const result = await searchAndExecute('/delete');
    expect(result.commandResults).toHaveLength(1);
    expect(result.commandResults?.[0]?.affectedCount).toBe(1);
    expect(chrome.tabs.remove).toHaveBeenCalledWith([1]);
  });
});
