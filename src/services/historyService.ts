import { storageService } from './storageService';
import { logger } from '../utils/logger';
import { CommandRecord, HistoryEntry } from '../store/commands/types';

export const HISTORY_STORAGE_PREFIX = 'undo_history_v1_window_';
export const HISTORY_SCHEMA_VERSION = 1;
export const HISTORY_MAX_MEMORY_STEPS = 200;
export const HISTORY_MAX_PERSISTED_STEPS = 100;
export const HISTORY_LIVE_EXPIRY_MS = 24 * 60 * 60 * 1000;
export const HISTORY_VAULT_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
export const HISTORY_MAX_BYTES = 1_000_000;

interface StoredHistory {
  version: number;
  undo: HistoryEntry[];
  redo: HistoryEntry[];
}

const LIVE_COMMAND_TYPES = new Set<CommandRecord['type']>([
  'move-tab',
  'move-island',
  'close-tabs',
  'add-tabs',
  'tab-property',
  'freeze-tabs',
  'group-tabs',
  'ungroup-tabs',
  'rename-group',
  'collapse-group',
  'order-live',
]);


let queue: Promise<unknown> = Promise.resolve();
let cachedWindowId: number | null = null;

const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
};

export async function resolveHistoryWindowId(): Promise<number> {
  if (cachedWindowId !== null) return cachedWindowId;
  try {
    const current = await chrome.windows.getCurrent();
    cachedWindowId = typeof current?.id === 'number' ? current.id : 0;
  } catch (error) {
    logger.debug('[HistoryService] Could not resolve window id:', error);
    cachedWindowId = 0;
  }
  return cachedWindowId;
}

function storageKey(windowId: number): string {
  return `${HISTORY_STORAGE_PREFIX}${windowId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return isInteger(value) && value >= 0;
}

function isPositiveId(value: unknown): value is number {
  return isInteger(value) && value > 0;
}

function isUniversalId(value: unknown): boolean {
  return (typeof value === 'string' && value.length > 0) || isFiniteNumber(value);
}

function isOptionalNumber(value: unknown): boolean {
  return value === undefined || isFiniteNumber(value);
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isOptionalFingerprint(value: unknown): boolean {
  if (value === undefined) return true;
  if (!isRecord(value)) return false;
  return isOptionalString(value.url) && isOptionalString(value.title);
}

function isGroupDescriptor(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.title === 'string' &&
    typeof value.color === 'string' &&
    isOptionalBoolean(value.collapsed)
  );
}

function isSnapshotGroup(value: unknown): boolean {
  return isRecord(value) && typeof value.key === 'string' && isGroupDescriptor(value);
}

function isTabRestoreSnapshot(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.title === 'string' &&
    typeof value.url === 'string' &&
    isOptionalString(value.favicon) &&
    isOptionalBoolean(value.pinned) &&
    isOptionalBoolean(value.muted) &&
    isOptionalBoolean(value.discarded) &&
    isOptionalBoolean(value.active) &&
    isOptionalNumber(value.index) &&
    isOptionalNumber(value.windowId) &&
    (value.group === undefined || value.group === null || isSnapshotGroup(value.group))
  );
}

function isTabRestoreEntry(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isTabRestoreSnapshot(value.snapshot) &&
    (value.currentTabId === null || isFiniteNumber(value.currentTabId)) &&
    (value.historyTabId === undefined || value.historyTabId === null || isFiniteNumber(value.historyTabId))
  );
}

function isVaultTabItem(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isUniversalId(value.id) &&
    typeof value.title === 'string' &&
    typeof value.url === 'string' &&
    typeof value.favicon === 'string' &&
    isFiniteNumber(value.savedAt) &&
    isUniversalId(value.originalId) &&
    isOptionalBoolean(value.wasPinned) &&
    isOptionalBoolean(value.wasMuted) &&
    isOptionalBoolean(value.wasFrozen)
  );
}

function isVaultIslandItem(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isUniversalId(value.id) &&
    typeof value.title === 'string' &&
    typeof value.color === 'string' &&
    typeof value.collapsed === 'boolean' &&
    Array.isArray(value.tabs) &&
    value.tabs.every(isVaultTabItem) &&
    isFiniteNumber(value.savedAt) &&
    isUniversalId(value.originalId)
  );
}

function isVaultItem(value: unknown): boolean {
  return isVaultTabItem(value) || isVaultIslandItem(value);
}

function isVaultDiffPayload(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.added) || !value.added.every(isVaultItem)) return false;
  if (!Array.isArray(value.removed)) return false;
  const removedValid = value.removed.every((entry) =>
    isRecord(entry) && isVaultItem(entry.item) && isNonNegativeInteger(entry.index)
  );
  if (!removedValid) return false;
  if (!Array.isArray(value.changed)) return false;
  const changedValid = value.changed.every((entry) =>
    isRecord(entry) && isVaultItem(entry.before) && isVaultItem(entry.after)
  );
  if (!changedValid) return false;
  const orderValid = (order: unknown): boolean =>
    order === undefined || (Array.isArray(order) && order.every((id) => typeof id === 'string'));
  return orderValid(value.orderBefore) && orderValid(value.orderAfter);
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((id) => isPositiveId(id));
}

function isUngroupEntry(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isPositiveId(value.tabId) &&
    isOptionalString(value.groupKey) &&
    (value.group === null || isGroupDescriptor(value.group)) &&
    (value.groupId === undefined || value.groupId === null || isPositiveId(value.groupId))
  );
}

export function isCommandRecord(value: unknown, depth = 0): value is CommandRecord {
  if (depth > 10) return false;
  if (!isRecord(value)) return false;
  if (typeof value.type !== 'string' || !isRecord(value.payload)) return false;
  const payload = value.payload;

  switch (value.type) {
    case 'move-tab':
      return (
        isPositiveId(payload.tabId) &&
        isNonNegativeInteger(payload.fromIndex) &&
        isNonNegativeInteger(payload.toIndex) &&
        isInteger(payload.fromGroupId) &&
        isInteger(payload.toGroupId) &&
        isInteger(payload.fromWindowId) &&
        isInteger(payload.toWindowId) &&
        isOptionalFingerprint(payload.fingerprint)
      );
    case 'move-island':
      return (
        isPositiveId(payload.islandId) &&
        isNonNegativeInteger(payload.fromIndex) &&
        isNonNegativeInteger(payload.toIndex) &&
        isInteger(payload.fromWindowId) &&
        isInteger(payload.toWindowId)
      );
    case 'vault-diff':
      return isVaultDiffPayload(payload);
    case 'close-tabs':
    case 'add-tabs':
      return Array.isArray(payload.tabs) && payload.tabs.every(isTabRestoreEntry);
    case 'tab-property':
      return (
        isPositiveId(payload.tabId) &&
        (payload.property === 'pinned' || payload.property === 'muted') &&
        typeof payload.before === 'boolean' &&
        typeof payload.after === 'boolean' &&
        isOptionalFingerprint(payload.fingerprint)
      );
    case 'freeze-tabs':
      return isNumberArray(payload.tabIds);
    case 'group-tabs':
      return (
        isNumberArray(payload.tabIds) &&
        isGroupDescriptor(payload.group) &&
        (payload.groupId === null || isPositiveId(payload.groupId))
      );
    case 'ungroup-tabs':
      return Array.isArray(payload.tabs) && payload.tabs.every(isUngroupEntry);
    case 'rename-group':
      return (
        isPositiveId(payload.groupId) &&
        typeof payload.before === 'string' &&
        typeof payload.after === 'string'
      );
    case 'collapse-group':
      return (
        isPositiveId(payload.groupId) &&
        typeof payload.before === 'boolean' &&
        typeof payload.after === 'boolean'
      );
    case 'order-live':
      return (
        Array.isArray(payload.before) &&
        payload.before.every((id) => typeof id === 'string') &&
        Array.isArray(payload.after) &&
        payload.after.every((id) => typeof id === 'string')
      );
    case 'batch':
      return (
        Array.isArray(payload.steps) &&
        payload.steps.every((step) => isCommandRecord(step, depth + 1))
      );
    default:
      return false;
  }
}

function isValidEntry(value: unknown): value is HistoryEntry {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.label === 'string' &&
    typeof value.timestamp === 'number' &&
    Number.isFinite(value.timestamp) &&
    isCommandRecord(value.command)
  );
}

export function isLiveCommand(command: CommandRecord): boolean {
  if (command.type === 'batch') {
    return command.payload.steps.some(isLiveCommand);
  }
  return LIVE_COMMAND_TYPES.has(command.type);
}

export function getEntryExpiry(entry: HistoryEntry): number {
  return entry.timestamp + (isLiveCommand(entry.command) ? HISTORY_LIVE_EXPIRY_MS : HISTORY_VAULT_EXPIRY_MS);
}

export function pruneExpiredEntries(entries: HistoryEntry[], now = Date.now()): HistoryEntry[] {
  return entries.filter((entry) => entry.timestamp > 0 && getEntryExpiry(entry) > now);
}

export function estimateHistoryBytes(entries: HistoryEntry[]): number {
  return JSON.stringify(entries).length;
}

export function trimPersistedEntries(undo: HistoryEntry[], redo: HistoryEntry[]): { undo: HistoryEntry[]; redo: HistoryEntry[] } {
  const now = Date.now();
  let cleanUndo = pruneExpiredEntries(undo, now).slice(-HISTORY_MAX_PERSISTED_STEPS);
  let cleanRedo = pruneExpiredEntries(redo, now).slice(0, HISTORY_MAX_PERSISTED_STEPS);

  while (cleanUndo.length > 0 || cleanRedo.length > 0) {
    if (estimateHistoryBytes([...cleanUndo, ...cleanRedo]) <= HISTORY_MAX_BYTES) break;
    if (cleanUndo.length > 0) cleanUndo = cleanUndo.slice(1);
    else cleanRedo = cleanRedo.slice(1);
  }

  return { undo: cleanUndo, redo: cleanRedo };
}

export async function loadHistory(windowId?: number): Promise<{ undo: HistoryEntry[]; redo: HistoryEntry[] }> {
  const resolvedWindowId = windowId ?? await resolveHistoryWindowId();
  try {
    const result = await storageService.getLocal([storageKey(resolvedWindowId)]);
    const raw = result[storageKey(resolvedWindowId)];
    if (!isRecord(raw)) return { undo: [], redo: [] };
    const stored = raw as Partial<StoredHistory>;
    if (stored.version !== HISTORY_SCHEMA_VERSION) {
      logger.warn('[HistoryService] Unknown history version, ignoring stored history');
      return { undo: [], redo: [] };
    }
    const undo = Array.isArray(stored.undo) ? stored.undo.filter(isValidEntry) : [];
    const redo = Array.isArray(stored.redo) ? stored.redo.filter(isValidEntry) : [];
    const trimmed = trimPersistedEntries(undo, redo);
    return trimmed;
  } catch (error) {
    logger.warn('[HistoryService] Failed to load history:', error);
    return { undo: [], redo: [] };
  }
}

export async function saveHistory(undo: HistoryEntry[], redo: HistoryEntry[], windowId?: number): Promise<void> {
  const resolvedWindowId = windowId ?? await resolveHistoryWindowId();
  const key = storageKey(resolvedWindowId);
  await enqueue(async () => {
    const trimmed = trimPersistedEntries(undo, redo);
    const payload: StoredHistory = {
      version: HISTORY_SCHEMA_VERSION,
      undo: trimmed.undo,
      redo: trimmed.redo,
    };
    try {
      await storageService.setLocal({ [key]: payload });
    } catch (error) {
      logger.warn('[HistoryService] Failed to save history, retrying with smaller history:', error);
      const halfUndo = trimmed.undo.slice(-Math.max(1, Math.floor(trimmed.undo.length / 2)));
      const halfRedo = trimmed.redo.slice(0, Math.max(1, Math.floor(trimmed.redo.length / 2)));
      try {
        await storageService.setLocal({ [key]: { version: HISTORY_SCHEMA_VERSION, undo: halfUndo, redo: halfRedo } });
      } catch (retryError) {
        logger.warn('[HistoryService] Could not persist history; keeping it in memory only:', retryError);
      }
    }
  });
}

export async function clearStoredHistory(windowId?: number): Promise<void> {
  const resolvedWindowId = windowId ?? await resolveHistoryWindowId();
  await enqueue(async () => {
    try {
      await storageService.setLocal({
        [storageKey(resolvedWindowId)]: { version: HISTORY_SCHEMA_VERSION, undo: [], redo: [] },
      });
    } catch (error) {
      logger.warn('[HistoryService] Failed to clear stored history:', error);
    }
  });
}

export function resetHistoryServiceForTests(): void {
  cachedWindowId = null;
  queue = Promise.resolve();
}
