import { VaultItem } from '../../types/index';
import { VaultDiffPayload, VaultDiffRemoved } from './types';

const itemKey = (item: VaultItem): string => String(item.id);

const serialize = (item: VaultItem): string => JSON.stringify(item);

const sameItem = (a: VaultItem, b: VaultItem): boolean => serialize(a) === serialize(b);

const orderKey = (items: VaultItem[]): string => items.map(itemKey).join('\u0000');

export function createVaultDiff(before: VaultItem[], after: VaultItem[]): VaultDiffPayload | null {
  if (before === after) return null;
  if (orderKey(before) === orderKey(after) && before.every((item, index) => sameItem(item, after[index]))) {
    return null;
  }

  const beforeMap = new Map<string, VaultItem>();
  const afterMap = new Map<string, VaultItem>();
  before.forEach((item) => beforeMap.set(itemKey(item), item));
  after.forEach((item) => afterMap.set(itemKey(item), item));

  const added: VaultItem[] = [];
  after.forEach((item) => {
    if (!beforeMap.has(itemKey(item))) added.push(item);
  });

  const removed: VaultDiffRemoved[] = [];
  before.forEach((item, index) => {
    if (!afterMap.has(itemKey(item))) removed.push({ item, index });
  });

  const changed: { before: VaultItem; after: VaultItem }[] = [];
  before.forEach((item) => {
    const next = afterMap.get(itemKey(item));
    if (next && !sameItem(item, next)) {
      changed.push({ before: item, after: next });
    }
  });

  const beforeOrder = before.map(itemKey);
  const afterOrder = after.map(itemKey);
  const orderChanged = beforeOrder.length !== afterOrder.length || beforeOrder.some((id, index) => id !== afterOrder[index]);

  if (added.length === 0 && removed.length === 0 && changed.length === 0 && !orderChanged) {
    return null;
  }

  return {
    added,
    removed,
    changed,
    orderBefore: orderChanged ? beforeOrder : undefined,
    orderAfter: orderChanged ? afterOrder : undefined,
  };
}

function applyOrder(items: VaultItem[], targetOrder: string[]): VaultItem[] {
  const orderIndex = new Map<string, number>();
  targetOrder.forEach((id, index) => orderIndex.set(id, index));
  const known: VaultItem[] = [];
  const unknown: VaultItem[] = [];
  items.forEach((item) => {
    if (orderIndex.has(itemKey(item))) known.push(item);
    else unknown.push(item);
  });
  known.sort((a, b) => (orderIndex.get(itemKey(a)) ?? 0) - (orderIndex.get(itemKey(b)) ?? 0));
  return [...known, ...unknown];
}

export interface VaultDiffApplyResult {
  vault: VaultItem[];
  changed: boolean;
  warnings: string[];
}

export function applyVaultDiff(
  current: VaultItem[],
  diff: VaultDiffPayload,
  direction: 'forward' | 'backward'
): VaultDiffApplyResult {
  const warnings: string[] = [];
  let next = [...current];
  let changed = false;

  const findIndex = (id: string): number => next.findIndex((item) => itemKey(item) === id);

  const addItems = (items: { item: VaultItem; index?: number }[]) => {
    const sorted = [...items].sort((a, b) => (a.index ?? Number.MAX_SAFE_INTEGER) - (b.index ?? Number.MAX_SAFE_INTEGER));
    sorted.forEach(({ item, index }) => {
      const id = itemKey(item);
      if (findIndex(id) !== -1) {
        warnings.push(`Skipped "${item.title || id}": it already exists.`);
        return;
      }
      const insertAt = typeof index === 'number' ? Math.max(0, Math.min(index, next.length)) : next.length;
      next.splice(insertAt, 0, item);
      changed = true;
    });
  };

  const removeItems = (items: VaultItem[], expected?: (item: VaultItem) => VaultItem | undefined) => {
    items.forEach((item) => {
      const id = itemKey(item);
      const idx = findIndex(id);
      if (idx === -1) {
        warnings.push(`Skipped "${item.title || id}": it is no longer in the vault.`);
        return;
      }
      const expectedItem = expected?.(item);
      if (expectedItem && !sameItem(next[idx], expectedItem)) {
        warnings.push(`Skipped "${item.title || id}": it changed since this action.`);
        return;
      }
      next.splice(idx, 1);
      changed = true;
    });
  };

  const changeItems = (changes: { target: VaultItem; expected: VaultItem }[]) => {
    changes.forEach(({ target, expected }) => {
      const id = itemKey(target);
      const idx = findIndex(id);
      if (idx === -1) {
        warnings.push(`Skipped "${target.title || id}": it is no longer in the vault.`);
        return;
      }
      if (!sameItem(next[idx], expected)) {
        warnings.push(`Skipped "${target.title || id}": it changed since this action.`);
        return;
      }
      next[idx] = target;
      changed = true;
    });
  };

  if (direction === 'backward') {
    removeItems(
      diff.added,
      (addedItem) => diff.added.find((item) => itemKey(item) === itemKey(addedItem))
    );
    addItems(diff.removed.map(({ item, index }) => ({ item, index })));
    changeItems(diff.changed.map(({ before, after }) => ({ target: before, expected: after })));
    if (diff.orderBefore) {
      const reordered = applyOrder(next, diff.orderBefore);
      if (orderKey(reordered) !== orderKey(next)) {
        next = reordered;
        changed = true;
      }
    }
  } else {
    removeItems(
      diff.removed.map(({ item }) => item),
      (removedItem) => {
        const entry = diff.removed.find((r) => itemKey(r.item) === itemKey(removedItem));
        return entry?.item;
      }
    );
    addItems(diff.added.map((item) => ({ item })));
    changeItems(diff.changed.map(({ before, after }) => ({ target: after, expected: before })));
    if (diff.orderAfter) {
      const reordered = applyOrder(next, diff.orderAfter);
      if (orderKey(reordered) !== orderKey(next)) {
        next = reordered;
        changed = true;
      }
    }
  }

  return { vault: next, changed, warnings };
}

export function isVaultDiffPayload(value: unknown): value is VaultDiffPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as Partial<VaultDiffPayload>;
  return Array.isArray(payload.added) && Array.isArray(payload.removed) && Array.isArray(payload.changed);
}
