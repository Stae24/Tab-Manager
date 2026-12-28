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

const KNOWN_TYPES = new Set<CommandRecord['type']>([
  ...LIVE_COMMAND_TYPES,
  'vault-diff',
  'batch',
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

export function isCommandRecord(value: unknown): value is CommandRecord {
  if (!isRecord(value)) return false;
  if (typeof value.type !== 'string' || !isRecord(value.payload)) return false;
  if (!KNOWN_TYPES.has(value.type as CommandRecord['type'])) return false;
  if (value.type === 'batch') {
    const steps = (value.payload as { steps?: unknown }).steps;
    return Array.isArray(steps) && steps.every(isCommandRecord);
  }
  return true;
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
