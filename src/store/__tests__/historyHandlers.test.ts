import { describe, it, expect, vi, beforeEach } from 'vitest';

const serviceMock = vi.hoisted(() => {
  let nextTabId = 500;
  return {
    resetNextTabId: () => { nextTabId = 500; },
    nextTabId: () => {
      nextTabId += 1;
      return nextTabId;
    },
    tabService: {
      moveTab: vi.fn(),
      moveIsland: vi.fn(),
      groupTab: vi.fn(),
      ungroupTab: vi.fn(),
      getTab: vi.fn(),
      closeTab: vi.fn(),
      closeTabs: vi.fn(),
      createTab: vi.fn(),
      createIsland: vi.fn(),
      pinTab: vi.fn(),
      unpinTab: vi.fn(),
      muteTab: vi.fn(),
      unmuteTab: vi.fn(),
      discardTab: vi.fn(),
      discardTabs: vi.fn(),
      reloadTab: vi.fn(),
      updateTabGroup: vi.fn(),
      updateTabGroupCollapse: vi.fn(),
      getTabGroup: vi.fn(),
      getLiveTabsAndGroups: vi.fn(),
    },
  };
});

vi.mock('../../services/tabService', () => ({ tabService: serviceMock.tabService }));

import { executeRecord } from '../commands/handlers';
import { applyVaultDiff, createVaultDiff } from '../commands/vaultDiff';
import type { CommandContext, CommandRecord, TabRestoreEntry } from '../commands/types';
import type { StoreState } from '../types';
import type { VaultItem, VaultTab } from '../../types/index';

const tabService = serviceMock.tabService;

function makeVaultTab(id: string, title: string): VaultTab {
  return {
    id,
    title,
    url: `https://${id}.test`,
    favicon: '',
    savedAt: 1000,
    originalId: -1,
  };
}

function createVaultContext(initialVault: VaultItem[]) {
  let vault = [...initialVault];
  const persistVault = vi.fn(async (nextVault: VaultItem[]) => {
    vault = nextVault;
    return { success: true };
  });
  const ctx: CommandContext = {
    get: () =>
      ({
        vault,
        appearanceSettings: { vaultSyncEnabled: false },
        persistVault,
      }) as unknown as StoreState,
    set: (partial: Partial<StoreState>) => {
      if (partial.vault) vault = partial.vault;
    },
  };
  return { ctx, getVault: () => vault, persistVault };
}

describe('command handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    serviceMock.resetNextTabId();
    tabService.moveTab.mockResolvedValue(undefined);
    tabService.moveIsland.mockResolvedValue(undefined);
    tabService.groupTab.mockResolvedValue(undefined);
    tabService.ungroupTab.mockResolvedValue(undefined);
    tabService.closeTab.mockResolvedValue(undefined);
    tabService.closeTabs.mockResolvedValue(undefined);
    tabService.pinTab.mockResolvedValue(undefined);
    tabService.unpinTab.mockResolvedValue(undefined);
    tabService.muteTab.mockResolvedValue(undefined);
    tabService.unmuteTab.mockResolvedValue(undefined);
    tabService.discardTab.mockResolvedValue({ id: 1 });
    tabService.reloadTab.mockResolvedValue(undefined);
    tabService.updateTabGroup.mockResolvedValue(true);
    tabService.updateTabGroupCollapse.mockResolvedValue(true);
    tabService.createIsland.mockResolvedValue(77);
    tabService.createTab.mockImplementation(async () => ({ id: serviceMock.nextTabId() }));
    tabService.getTab.mockResolvedValue({ id: 1, url: 'https://example.com', title: 'Example' });
  });

  it('skips a tab move when the tab fingerprint does not match', async () => {
    tabService.getTab.mockResolvedValue({ id: 1, url: 'https://different.com', title: 'Other' });
    const record: CommandRecord = {
      type: 'move-tab',
      payload: {
        tabId: 1,
        fromIndex: 0,
        toIndex: 2,
        fromGroupId: -1,
        toGroupId: -1,
        fromWindowId: 1,
        toWindowId: 1,
        fingerprint: { url: 'https://example.com' },
      },
    };

    const result = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(result.skipped).toBe(true);
    expect(result.warnings?.[0]).toContain('different page');
    expect(tabService.moveTab).not.toHaveBeenCalled();
  });

  it('skips a tab move when the tab no longer exists', async () => {
    tabService.getTab.mockRejectedValue(new Error('No tab with id: 1'));
    const record: CommandRecord = {
      type: 'move-tab',
      payload: {
        tabId: 1,
        fromIndex: 0,
        toIndex: 2,
        fromGroupId: -1,
        toGroupId: -1,
        fromWindowId: 1,
        toWindowId: 1,
        fingerprint: { url: 'https://example.com' },
      },
    };
    const result = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(result.skipped).toBe(true);
    expect(tabService.moveTab).not.toHaveBeenCalled();
  });

  it('moves a tab forward and backward', async () => {
    const record: CommandRecord = {
      type: 'move-tab',
      payload: {
        tabId: 4,
        fromIndex: 1,
        toIndex: 3,
        fromGroupId: 10,
        toGroupId: 20,
        fromWindowId: 1,
        toWindowId: 1,
      },
    };
    await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(tabService.moveTab).toHaveBeenCalledWith(4, 3, 1);
    expect(tabService.groupTab).toHaveBeenCalledWith(4, 20);

    await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(tabService.moveTab).toHaveBeenLastCalledWith(4, 1, 1);
    expect(tabService.groupTab).toHaveBeenLastCalledWith(4, 10);
  });

  it('recreates a dissolved source group when undoing a move out of it', async () => {
    tabService.groupTab.mockRejectedValueOnce(new Error('No group with id: 20'));
    tabService.createIsland.mockResolvedValueOnce(88);
    const record: CommandRecord = {
      type: 'move-tab',
      payload: {
        tabId: 5,
        fromIndex: 2,
        toIndex: 3,
        fromGroupId: 20,
        toGroupId: -1,
        fromWindowId: 1,
        toWindowId: 1,
        fromGroup: { title: 'Solo Group', color: 'blue', collapsed: true },
      },
    };
    const result = await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(result).toEqual({ ok: true, idRemap: { 'group:20': '88' } });
    expect(tabService.moveTab).toHaveBeenCalledWith(5, 2, 1);
    expect(tabService.groupTab).toHaveBeenCalledWith(5, 20);
    expect(tabService.createIsland).toHaveBeenCalledWith([5], 'Solo Group', 'blue');
    expect(tabService.updateTabGroup).toHaveBeenCalledWith(88, { title: 'Solo Group', color: 'blue' });
    expect(tabService.updateTabGroupCollapse).toHaveBeenCalledWith(88, true);
  });

  it('recreates closed tabs with new IDs on undo and closes them again on redo', async () => {
    const entries: TabRestoreEntry[] = [
      {
        snapshot: {
          title: 'One',
          url: 'https://one.test',
          pinned: true,
          muted: true,
          index: 0,
          windowId: 1,
          group: { key: 'live-group-9', title: 'Work', color: 'blue', collapsed: true },
        },
        currentTabId: null,
      },
      {
        snapshot: { title: 'Two', url: 'https://two.test', group: { key: 'live-group-9', title: 'Work', color: 'blue', collapsed: true } },
        currentTabId: null,
      },
    ];
    const record: CommandRecord = { type: 'close-tabs', payload: { tabs: entries } };

    const undoResult = await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(undoResult.ok).toBe(true);
    expect(entries[0].currentTabId).toBe(501);
    expect(entries[1].currentTabId).toBe(502);
    expect(tabService.createTab).toHaveBeenCalledWith({ url: 'https://one.test', active: false, pinned: true });
    expect(tabService.muteTab).toHaveBeenCalledWith(501);
    expect(tabService.createIsland).toHaveBeenCalledWith([501, 502], 'Work', 'blue');
    expect(tabService.updateTabGroupCollapse).toHaveBeenCalledWith(77, true);

    const redoResult = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(redoResult.ok).toBe(true);
    expect(tabService.closeTab).toHaveBeenCalledWith(501);
    expect(tabService.closeTab).toHaveBeenCalledWith(502);
    expect(entries[0].currentTabId).toBeNull();
  });

  it('reports warnings when closing multiple tabs partially fails', async () => {
    const entries: TabRestoreEntry[] = [
      { snapshot: { title: 'One', url: 'https://one.test' }, currentTabId: 10 },
      { snapshot: { title: 'Two', url: 'https://two.test' }, currentTabId: 11 },
    ];
    tabService.closeTab.mockImplementation(async (id: number) => {
      if (id === 11) throw new Error('Tab not found');
    });
    const record: CommandRecord = { type: 'close-tabs', payload: { tabs: entries } };

    const result = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(result.warnings).toHaveLength(1);
    expect(entries[0].currentTabId).toBeNull();
    expect(entries[1].currentTabId).toBe(11);
  });

  it('undoes and redoes add-tabs, updating IDs when tabs are recreated', async () => {
    const entries: TabRestoreEntry[] = [
      { snapshot: { title: 'One', url: 'https://one.test' }, currentTabId: 50 },
    ];
    const record: CommandRecord = { type: 'add-tabs', payload: { tabs: entries } };

    await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(tabService.closeTab).toHaveBeenCalledWith(50);
    expect(entries[0].currentTabId).toBeNull();

    await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(entries[0].currentTabId).toBe(501);
  });

  it('skips pin changes when the tab fingerprint mismatches', async () => {
    tabService.getTab.mockResolvedValue({ id: 3, url: 'https://moved.test', title: 'Moved' });
    const record: CommandRecord = {
      type: 'tab-property',
      payload: {
        tabId: 3,
        property: 'pinned',
        before: false,
        after: true,
        fingerprint: { url: 'https://original.test' },
      },
    };
    const result = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(result.skipped).toBe(true);
    expect(tabService.pinTab).not.toHaveBeenCalled();
  });

  it('reloads frozen tabs on undo and warns that page state is lost', async () => {
    const record: CommandRecord = { type: 'freeze-tabs', payload: { tabIds: [5, 6] } };
    const result = await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(tabService.reloadTab).toHaveBeenCalledWith(5);
    expect(tabService.reloadTab).toHaveBeenCalledWith(6);
    expect(result.warnings?.join(' ')).toContain('Page state could not be restored');
  });

  it('restores ungrouped tabs into their old group on undo', async () => {
    const record: CommandRecord = {
      type: 'ungroup-tabs',
      payload: {
        tabs: [
          { tabId: 1, groupKey: 'g1', group: { title: 'Work', color: 'blue', collapsed: false } },
          { tabId: 2, groupKey: 'g1', group: { title: 'Work', color: 'blue', collapsed: false } },
        ],
      },
    };
    const result = await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(tabService.createIsland).toHaveBeenCalledWith([1, 2], 'Work', 'blue');

    await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(tabService.ungroupTab).toHaveBeenCalledWith(1);
    expect(tabService.ungroupTab).toHaveBeenCalledWith(2);
  });

  it('applies a vault diff forward and backward, keeping unrelated vault items', async () => {
    const tabA = makeVaultTab('vault-a', 'A');
    const tabB = makeVaultTab('vault-b', 'B');
    const before = [tabA];
    const after = [tabA, tabB];
    const diff = createVaultDiff(before, after);
    expect(diff).not.toBeNull();
    if (!diff) return;

    const harness = createVaultContext(after);
    const record: CommandRecord = { type: 'vault-diff', payload: diff };

    const undoResult = await executeRecord(record, 'backward', harness.ctx);
    expect(undoResult.ok).toBe(true);
    expect(harness.getVault().map((item) => item.id)).toEqual(['vault-a']);
    expect(harness.persistVault).toHaveBeenCalledTimes(1);

    const redoResult = await executeRecord(record, 'forward', harness.ctx);
    expect(redoResult.ok).toBe(true);
    expect(harness.getVault().map((item) => item.id)).toEqual(['vault-a', 'vault-b']);
  });

  it('skips a vault diff when the affected item changed externally', async () => {
    const tabA = makeVaultTab('vault-a', 'A');
    const edited = makeVaultTab('vault-a', 'A renamed elsewhere');
    const diff = createVaultDiff([tabA], []);
    expect(diff).not.toBeNull();
    if (!diff) return;

    const harness = createVaultContext([edited]);
    const record: CommandRecord = { type: 'vault-diff', payload: diff };
    const result = await executeRecord(record, 'forward', harness.ctx);

    expect(result.ok).toBe(true);
    expect(result.skipped).toBe(true);
    expect(result.warnings?.[0]).toContain('changed since this action');
    expect(harness.getVault().map((item) => item.id)).toEqual(['vault-a']);
    expect(harness.persistVault).not.toHaveBeenCalled();
  });

  it('does not overwrite a vault item that changed externally when undoing an add', async () => {
    const added = makeVaultTab('vault-new', 'New');
    const edited = makeVaultTab('vault-new', 'New edited');
    const diff = createVaultDiff([], [added]);
    expect(diff).not.toBeNull();
    if (!diff) return;

    const harness = createVaultContext([edited]);
    const result = await executeRecord({ type: 'vault-diff', payload: diff }, 'backward', harness.ctx);
    expect(result.ok).toBe(true);
    expect(result.skipped).toBe(true);
    expect(harness.getVault()).toHaveLength(1);
  });

  it('runs a batch in reverse order when undoing', async () => {
    const order: string[] = [];
    tabService.moveTab.mockImplementation(async (tabId: number) => { order.push(`tab-${tabId}`); });
    tabService.moveIsland.mockImplementation(async (islandId: number) => { order.push(`island-${islandId}`); });
    const record: CommandRecord = {
      type: 'batch',
      payload: {
        steps: [
          { type: 'move-tab', payload: { tabId: 1, fromIndex: 0, toIndex: 1, fromGroupId: -1, toGroupId: -1, fromWindowId: 1, toWindowId: 1 } },
          { type: 'move-island', payload: { islandId: 5, fromIndex: 0, toIndex: 1, fromWindowId: 1, toWindowId: 1 } },
        ],
      },
    };

    const result = await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(order).toEqual(['island-5', 'tab-1']);
  });

  it('reports an error when a batch step fails and stops the batch', async () => {
    tabService.moveTab.mockRejectedValueOnce(new Error('move failed'));
    const order: string[] = [];
    tabService.moveIsland.mockImplementation(async () => { order.push('island'); });
    const record: CommandRecord = {
      type: 'batch',
      payload: {
        steps: [
          { type: 'move-tab', payload: { tabId: 1, fromIndex: 0, toIndex: 1, fromGroupId: -1, toGroupId: -1, fromWindowId: 1, toWindowId: 1 } },
          { type: 'move-island', payload: { islandId: 5, fromIndex: 0, toIndex: 1, fromWindowId: 1, toWindowId: 1 } },
        ],
      },
    };

    const result = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('move failed');
    expect(order).toEqual([]);
  });

  it('returns tab and group ID remaps when recreating closed tabs', async () => {
    const group = { key: 'live-group-9', title: 'Work', color: 'blue', collapsed: false };
    const entries: TabRestoreEntry[] = [
      { snapshot: { title: 'One', url: 'https://one.test', group }, currentTabId: null, historyTabId: 5 },
      { snapshot: { title: 'Two', url: 'https://two.test', group }, currentTabId: null, historyTabId: 6 },
    ];
    const record: CommandRecord = { type: 'close-tabs', payload: { tabs: entries } };

    const result = await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(result.idRemap).toEqual({ 'tab:5': '501', 'tab:6': '502', 'group:9': '77' });
    expect(entries[0].historyTabId).toBe(501);
    expect(entries[0].snapshot.group?.key).toBe('live-group-77');
    expect(entries[1].snapshot.group?.key).toBe('live-group-77');
  });

  it('returns a group ID remap when redoing group-tabs', async () => {
    tabService.createIsland.mockResolvedValueOnce(77);
    const record: CommandRecord = {
      type: 'group-tabs',
      payload: {
        tabIds: [1, 2],
        group: { title: 'Work', color: 'blue', collapsed: false },
        groupId: 8,
      },
    };

    const result = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(result.idRemap).toEqual({ 'group:8': '77' });
    expect(record.payload.groupId).toBe(77);
  });

  it('remaps group IDs when restoring ungrouped tabs', async () => {
    const record: CommandRecord = {
      type: 'ungroup-tabs',
      payload: {
        tabs: [
          { tabId: 1, groupKey: 'live-group-8', group: { title: 'Work', color: 'blue', collapsed: false }, groupId: 8 },
          { tabId: 2, groupKey: 'live-group-8', group: { title: 'Work', color: 'blue', collapsed: false }, groupId: 8 },
        ],
      },
    };

    const result = await executeRecord(record, 'backward', createVaultContext([]).ctx);
    expect(result.ok).toBe(true);
    expect(result.idRemap).toEqual({ 'group:8': '77' });
    expect(record.payload.tabs[0].groupId).toBe(77);
    expect(record.payload.tabs[0].groupKey).toBe('live-group-77');
  });

  it('rolls back a tab move when regrouping fails', async () => {
    tabService.groupTab
      .mockRejectedValueOnce(new Error('group failed'))
      .mockResolvedValueOnce(undefined);
    const record: CommandRecord = {
      type: 'move-tab',
      payload: {
        tabId: 4,
        fromIndex: 1,
        toIndex: 3,
        fromGroupId: 10,
        toGroupId: 20,
        fromWindowId: 1,
        toWindowId: 1,
      },
    };

    const result = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('group failed');
    expect(tabService.moveTab).toHaveBeenNthCalledWith(1, 4, 3, 1);
    expect(tabService.moveTab).toHaveBeenNthCalledWith(2, 4, 1, 1);
    expect(tabService.groupTab).toHaveBeenNthCalledWith(1, 4, 20);
    expect(tabService.groupTab).toHaveBeenNthCalledWith(2, 4, 10);
  });

  it('rolls back completed steps when a later batch step fails', async () => {
    tabService.moveIsland.mockRejectedValueOnce(new Error('island failed'));
    const record: CommandRecord = {
      type: 'batch',
      payload: {
        steps: [
          { type: 'move-tab', payload: { tabId: 4, fromIndex: 1, toIndex: 3, fromGroupId: -1, toGroupId: -1, fromWindowId: 1, toWindowId: 1 } },
          { type: 'move-island', payload: { islandId: 5, fromIndex: 0, toIndex: 1, fromWindowId: 1, toWindowId: 1 } },
        ],
      },
    };

    const result = await executeRecord(record, 'forward', createVaultContext([]).ctx);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('island failed');
    expect(tabService.moveTab).toHaveBeenNthCalledWith(1, 4, 3, 1);
    expect(tabService.moveTab).toHaveBeenNthCalledWith(2, 4, 1, 1);
  });

  it('applyVaultDiff applies order-only changes', () => {
    const a = makeVaultTab('a', 'A');
    const b = makeVaultTab('b', 'B');
    const diff = createVaultDiff([a, b], [b, a]);
    expect(diff).not.toBeNull();
    if (!diff) return;

    const reordered = applyVaultDiff([b, a], diff, 'backward');
    expect(reordered.changed).toBe(true);
    expect(reordered.vault.map((item) => item.id)).toEqual(['a', 'b']);
  });
});
