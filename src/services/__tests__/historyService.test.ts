import { describe, it, expect, vi, beforeEach } from 'vitest';

const storageMock = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  failSet: false,
}));

vi.mock('../storageService', () => ({
  storageService: {
    getLocal: vi.fn(async (keys: string[] | null) => {
      if (keys === null) return { ...storageMock.data };
      const result: Record<string, unknown> = {};
      keys.forEach((key) => {
        if (key in storageMock.data) result[key] = storageMock.data[key];
      });
      return result;
    }),
    setLocal: vi.fn(async (items: object) => {
      if (storageMock.failSet) throw new Error('QUOTA_BYTES quota exceeded');
      Object.assign(storageMock.data, items);
    }),
  },
}));

import {
  loadHistory,
  saveHistory,
  clearStoredHistory,
  trimPersistedEntries,
  pruneExpiredEntries,
  isCommandRecord,
  resetHistoryServiceForTests,
  HISTORY_STORAGE_PREFIX,
  HISTORY_MAX_PERSISTED_STEPS,
  HISTORY_LIVE_EXPIRY_MS,
  HISTORY_VAULT_EXPIRY_MS,
  HISTORY_MAX_BYTES,
} from '../historyService';
import type { CommandRecord, HistoryEntry } from '../../store/commands/types';

const vaultCommand: CommandRecord = {
  type: 'vault-diff',
  payload: { added: [], removed: [], changed: [] },
};

const moveCommand: CommandRecord = {
  type: 'move-tab',
  payload: {
    tabId: 1,
    fromIndex: 0,
    toIndex: 1,
    fromGroupId: -1,
    toGroupId: -1,
    fromWindowId: 1,
    toWindowId: 1,
  },
};

function makeEntry(id: string, timestamp: number, command: CommandRecord = vaultCommand, label = `Step ${id}`): HistoryEntry {
  return { id, label, timestamp, command };
}

describe('historyService', () => {
  beforeEach(() => {
    storageMock.data = {};
    storageMock.failSet = false;
    vi.clearAllMocks();
    resetHistoryServiceForTests();
  });

  it('validates command records and rejects unknown or malformed types', () => {
    expect(isCommandRecord(vaultCommand)).toBe(true);
    expect(isCommandRecord({ type: 'unknown', payload: {} })).toBe(false);
    expect(isCommandRecord({ type: 'vault-diff', payload: null })).toBe(false);
    expect(isCommandRecord({ type: 'batch', payload: { steps: [{ type: 'nope', payload: {} }] } })).toBe(false);
    expect(isCommandRecord({ type: 'batch', payload: { steps: [moveCommand] } })).toBe(true);
  });

  it('rejects known command types whose payload does not match the expected shape', () => {
    expect(isCommandRecord({ type: 'close-tabs', payload: {} })).toBe(false);
    expect(isCommandRecord({ type: 'close-tabs', payload: { tabs: [{ snapshot: {}, currentTabId: null }] } })).toBe(false);
    expect(isCommandRecord({ type: 'tab-property', payload: { tabId: 1, property: 'other', before: false, after: true } })).toBe(false);
    expect(isCommandRecord({ type: 'freeze-tabs', payload: { tabIds: ['1'] } })).toBe(false);
    expect(isCommandRecord({ type: 'group-tabs', payload: { tabIds: [1], group: { title: 'Work', color: 'blue' }, groupId: 'bad' } })).toBe(false);
    expect(isCommandRecord({ type: 'order-live', payload: { before: ['live-tab-1'], after: [1] } })).toBe(false);
    expect(isCommandRecord({ type: 'vault-diff', payload: { added: [{ id: 'x' }], removed: [], changed: [] } })).toBe(false);
    expect(isCommandRecord({ type: 'batch', payload: { steps: [{ type: 'close-tabs', payload: {} }] } })).toBe(false);
    expect(isCommandRecord({
      type: 'close-tabs',
      payload: { tabs: [{ snapshot: { title: 'One', url: 'https://one.test' }, currentTabId: null }] },
    })).toBe(true);
  });

  it('drops stored entries with malformed known command payloads', async () => {
    const key = `${HISTORY_STORAGE_PREFIX}6`;
    storageMock.data[key] = {
      version: 1,
      undo: [
        makeEntry('good', Date.now()),
        makeEntry('broken-payload', Date.now(), { type: 'close-tabs', payload: {} } as unknown as CommandRecord),
        makeEntry('broken-batch', Date.now(), { type: 'batch', payload: { steps: [{ type: 'vault-diff', payload: [] }] } } as unknown as CommandRecord),
      ],
      redo: [],
    };

    const loaded = await loadHistory(6);
    expect(loaded.undo.map((entry) => entry.id)).toEqual(['good']);
  });

  it('saves and loads history for one window', async () => {
    const entries = [makeEntry('a', Date.now() - 1000), makeEntry('b', Date.now())];
    await saveHistory(entries, [], 7);

    const loaded = await loadHistory(7);
    expect(loaded.undo).toHaveLength(2);
    expect(loaded.undo[1].id).toBe('b');
    expect(loaded.redo).toHaveLength(0);
    expect(storageMock.data[`${HISTORY_STORAGE_PREFIX}7`]).toBeDefined();
  });

  it('drops corrupt and unknown entries when loading', async () => {
    const key = `${HISTORY_STORAGE_PREFIX}5`;
    storageMock.data[key] = {
      version: 1,
      undo: [
        makeEntry('good', Date.now()),
        { id: 'bad-shape' },
        { id: 'bad-type', label: 'x', timestamp: Date.now(), command: { type: 'mirror-universe', payload: {} } },
        makeEntry('good2', Date.now(), moveCommand),
      ],
      redo: 'not-an-array',
    };

    const loaded = await loadHistory(5);
    expect(loaded.undo.map((entry) => entry.id)).toEqual(['good', 'good2']);
    expect(loaded.redo).toEqual([]);
  });

  it('ignores stored history with an unknown schema version', async () => {
    storageMock.data[`${HISTORY_STORAGE_PREFIX}3`] = { version: 99, undo: [makeEntry('a', Date.now())], redo: [] };
    const loaded = await loadHistory(3);
    expect(loaded).toEqual({ undo: [], redo: [] });
  });

  it('prunes live commands after 24 hours and vault commands after 7 days', () => {
    const now = Date.now();
    const entries = [
      makeEntry('old-live', now - HISTORY_LIVE_EXPIRY_MS - 1000, moveCommand),
      makeEntry('fresh-live', now - HISTORY_LIVE_EXPIRY_MS + 5000, moveCommand),
      makeEntry('old-vault', now - HISTORY_VAULT_EXPIRY_MS - 1000, vaultCommand),
      makeEntry('fresh-vault', now - HISTORY_VAULT_EXPIRY_MS + 5000, vaultCommand),
    ];
    expect(pruneExpiredEntries(entries, now).map((entry) => entry.id)).toEqual(['fresh-live', 'fresh-vault']);
  });

  it('caps the number of persisted steps', () => {
    const now = Date.now();
    const undo = Array.from({ length: HISTORY_MAX_PERSISTED_STEPS + 25 }, (_, index) => makeEntry(`u${index}`, now));
    const redo = Array.from({ length: 10 }, (_, index) => makeEntry(`r${index}`, now));
    const trimmed = trimPersistedEntries(undo, redo);
    expect(trimmed.undo).toHaveLength(HISTORY_MAX_PERSISTED_STEPS);
    expect(trimmed.undo[0].id).toBe('u25');
    expect(trimmed.redo).toHaveLength(10);
  });

  it('drops the oldest entries until the size fits the byte cap', () => {
    const now = Date.now();
    const bigLabel = 'x'.repeat(400_000);
    const undo = [
      makeEntry('old', now - 2000, vaultCommand, bigLabel),
      makeEntry('mid', now - 1000, vaultCommand, bigLabel),
      makeEntry('new', now, vaultCommand, bigLabel),
    ];
    const trimmed = trimPersistedEntries(undo, []);
    expect(trimmed.undo).toHaveLength(2);
    expect(trimmed.undo.map((entry) => entry.id)).toEqual(['mid', 'new']);
    expect(JSON.stringify(trimmed.undo).length).toBeLessThanOrEqual(HISTORY_MAX_BYTES);
  });

  it('retries with less history when storage rejects the write, and never throws', async () => {
    const { storageService } = await import('../storageService');
    const setLocal = vi.mocked(storageService.setLocal);
    setLocal.mockRejectedValueOnce(new Error('QUOTA_BYTES quota exceeded'));

    const entries = [makeEntry('a', Date.now()), makeEntry('b', Date.now())];
    await expect(saveHistory(entries, [], 1)).resolves.toBeUndefined();
    expect(setLocal).toHaveBeenCalledTimes(2);
  });

  it('keeps history in memory without throwing when every write fails', async () => {
    storageMock.failSet = true;
    const entries = [makeEntry('a', Date.now())];
    await expect(saveHistory(entries, [], 1)).resolves.toBeUndefined();
    await expect(clearStoredHistory(1)).resolves.toBeUndefined();
  });

  it('returns empty history when storage read throws', async () => {
    const { storageService } = await import('../storageService');
    vi.mocked(storageService.getLocal).mockRejectedValueOnce(new Error('storage unavailable'));
    await expect(loadHistory(2)).resolves.toEqual({ undo: [], redo: [] });
  });
});
