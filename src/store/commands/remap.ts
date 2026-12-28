import type { CommandRecord, TabRestoreEntry, UngroupEntry } from './types';

type IdRemap = Record<string, string>;

const parseMappedId = (remap: IdRemap, prefix: 'tab' | 'group', id: number): number => {
  const raw = remap[`${prefix}:${id}`];
  if (!raw) return id;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : id;
};

export function remapTabId(remap: IdRemap, id: number): number {
  return parseMappedId(remap, 'tab', id);
}

export function remapGroupId(remap: IdRemap, id: number): number {
  return parseMappedId(remap, 'group', id);
}

export function remapLiveId(remap: IdRemap, value: string): string {
  const tabMatch = /^live-tab-(\d+)$/.exec(value);
  if (tabMatch) {
    const id = Number(tabMatch[1]);
    const next = remapTabId(remap, id);
    return next === id ? value : `live-tab-${next}`;
  }
  const groupMatch = /^live-group-(\d+)$/.exec(value);
  if (groupMatch) {
    const id = Number(groupMatch[1]);
    const next = remapGroupId(remap, id);
    return next === id ? value : `live-group-${next}`;
  }
  return value;
}

function remapTabEntries(remap: IdRemap, entries: TabRestoreEntry[]): void {
  entries.forEach((entry) => {
    if (typeof entry.currentTabId === 'number') {
      entry.currentTabId = remapTabId(remap, entry.currentTabId);
    }
    if (typeof entry.historyTabId === 'number') {
      entry.historyTabId = remapTabId(remap, entry.historyTabId);
    }
    if (entry.snapshot.group?.key) {
      const nextKey = remapLiveId(remap, entry.snapshot.group.key);
      if (nextKey !== entry.snapshot.group.key) {
        entry.snapshot.group = { ...entry.snapshot.group, key: nextKey };
      }
    }
  });
}

function remapUngroupEntries(remap: IdRemap, entries: UngroupEntry[]): void {
  entries.forEach((entry) => {
    entry.tabId = remapTabId(remap, entry.tabId);
    if (typeof entry.groupId === 'number') {
      entry.groupId = remapGroupId(remap, entry.groupId);
    }
    if (entry.groupKey) {
      entry.groupKey = remapLiveId(remap, entry.groupKey);
    }
  });
}

export function remapCommandRecord(record: CommandRecord, remap: IdRemap | undefined): CommandRecord {
  if (!remap || Object.keys(remap).length === 0) return record;

  switch (record.type) {
    case 'move-tab': {
      const p = record.payload;
      p.tabId = remapTabId(remap, p.tabId);
      p.fromGroupId = remapGroupId(remap, p.fromGroupId);
      p.toGroupId = remapGroupId(remap, p.toGroupId);
      break;
    }
    case 'move-island':
      record.payload.islandId = remapGroupId(remap, record.payload.islandId);
      break;
    case 'close-tabs':
    case 'add-tabs':
      remapTabEntries(remap, record.payload.tabs);
      break;
    case 'tab-property':
      record.payload.tabId = remapTabId(remap, record.payload.tabId);
      break;
    case 'freeze-tabs':
      record.payload.tabIds = record.payload.tabIds.map((id) => remapTabId(remap, id));
      break;
    case 'group-tabs': {
      const p = record.payload;
      p.tabIds = p.tabIds.map((id) => remapTabId(remap, id));
      if (typeof p.groupId === 'number') {
        p.groupId = remapGroupId(remap, p.groupId);
      }
      break;
    }
    case 'ungroup-tabs':
      remapUngroupEntries(remap, record.payload.tabs);
      break;
    case 'rename-group':
    case 'collapse-group':
      record.payload.groupId = remapGroupId(remap, record.payload.groupId);
      break;
    case 'order-live':
      record.payload.before = record.payload.before.map((id) => remapLiveId(remap, id));
      record.payload.after = record.payload.after.map((id) => remapLiveId(remap, id));
      break;
    case 'batch':
      record.payload.steps.forEach((step) => remapCommandRecord(step, remap));
      break;
    case 'vault-diff':
    case 'legacy':
      break;
  }

  return record;
}
