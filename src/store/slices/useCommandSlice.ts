import { StateCreator } from 'zustand';
import {
  Command,
  CommandRecord,
  CommandResult,
  HistoryEntry,
  HistoryLocation,
  HistoryToastState,
} from '../commands/types';
import { executeRecord } from '../commands/handlers';
import { remapCommandRecord } from '../commands/remap';
import { StoreState } from '../types';
import { logger } from '../../utils/logger';
import {
  HISTORY_MAX_MEMORY_STEPS,
  clearStoredHistory,
  loadHistory,
  saveHistory,
} from '../../services/historyService';

export const UNDO_STACK_LIMIT = HISTORY_MAX_MEMORY_STEPS;

export interface ExecuteCommandOptions {
  label?: string;
  notable?: boolean;
}

export interface RecordHistoryOptions {
  notable?: boolean;
  silent?: boolean;
}

export interface CommandSlice {
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  isCommandRunning: boolean;
  historyToast: HistoryToastState | null;
  executeCommand: (command: Command | CommandRecord, options?: ExecuteCommandOptions) => Promise<CommandResult>;
  recordHistory: (command: CommandRecord, label: string, options?: RecordHistoryOptions) => void;
  undo: () => Promise<CommandResult | null>;
  redo: () => Promise<CommandResult | null>;
  jumpToHistory: (location: HistoryLocation) => Promise<CommandResult | null>;
  clearHistory: () => Promise<void>;
  initHistory: () => Promise<void>;
  showHistoryToast: (toast: Omit<HistoryToastState, 'id'>) => void;
  dismissHistoryToast: () => void;
}

const legacyCommands = new Map<string, Command>();

let fallbackIdCounter = 0;

function createEntryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  fallbackIdCounter += 1;
  return `hist-${Date.now().toString(36)}-${fallbackIdCounter.toString(36)}`;
}

function isRecord(value: Command | CommandRecord): value is CommandRecord {
  return typeof (value as CommandRecord).type === 'string' && 'payload' in value;
}

export function defaultLabelForRecord(record: CommandRecord): string {
  switch (record.type) {
    case 'move-tab':
      return 'Move tab';
    case 'move-island':
      return 'Move group';
    case 'vault-diff':
      return 'Vault change';
    case 'close-tabs':
      return record.payload.tabs.length === 1 ? 'Close tab' : `Close ${record.payload.tabs.length} tabs`;
    case 'add-tabs':
      return record.payload.tabs.length === 1 ? 'Open tab' : `Open ${record.payload.tabs.length} tabs`;
    case 'tab-property':
      return record.payload.property === 'pinned' ? 'Pin/unpin tab' : 'Mute/unmute tab';
    case 'freeze-tabs':
      return 'Freeze tabs';
    case 'group-tabs':
      return 'Group tabs';
    case 'ungroup-tabs':
      return 'Ungroup tabs';
    case 'rename-group':
      return 'Rename group';
    case 'collapse-group':
      return 'Collapse group';
    case 'order-live':
      return 'Reorder live tabs';
    case 'batch':
      return 'Batch action';
    case 'legacy':
      return record.payload.label || 'Action';
    default:
      return 'Action';
  }
}

function isNotableRecord(record: CommandRecord): boolean {
  if (record.type === 'close-tabs' || record.type === 'add-tabs' || record.type === 'batch') return true;
  return false;
}

function summarizeWarnings(result: CommandResult): string {
  const warnings = result.warnings ?? [];
  if (warnings.length === 0) return '';
  if (warnings.length === 1) return warnings[0];
  return `${warnings[0]} (+${warnings.length - 1} more)`;
}

function remapEntry(entry: HistoryEntry, remap: Record<string, string> | undefined): HistoryEntry {
  if (remap) remapCommandRecord(entry.command, remap);
  return entry;
}

export const createCommandSlice: StateCreator<StoreState, [], [], CommandSlice> = (set, get) => {
  const context = {
    get: () => get(),
    set: (partial: Partial<StoreState>) => set(partial),
  };

  const notify = (toast: Omit<HistoryToastState, 'id'>) => {
    set({ historyToast: { ...toast, id: createEntryId() } });
  };

  const persistStacks = (undoStack: HistoryEntry[], redoStack: HistoryEntry[]) => {
    void saveHistory(undoStack, redoStack).catch((error: unknown) => {
      logger.warn('[CommandSlice] Failed to persist history:', error);
    });
  };

  const runStep = async (area: 'undo' | 'redo'): Promise<{ moved: boolean; result?: CommandResult }> => {
    const state = get();
    const source = area === 'undo' ? state.undoStack : state.redoStack;
    if (source.length === 0) return { moved: false };

    const entry = area === 'undo' ? source[source.length - 1] : source[0];
    const direction = area === 'undo' ? 'backward' : 'forward';
    const verb = area === 'undo' ? 'Undo' : 'Redo';

    let result: CommandResult;
    if (entry.command.type === 'legacy') {
      const legacy = legacyCommands.get(entry.id);
      if (!legacy) {
        result = { ok: false, error: 'This action cannot be replayed.' };
      } else {
        try {
          if (area === 'undo') await legacy.undo();
          else await legacy.execute();
          result = { ok: true };
        } catch (error: unknown) {
          result = { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      }
    } else {
      result = await executeRecord(entry.command, direction, context);
    }

    if (!result.ok) {
      const message = `${verb} failed: ${result.error || 'Unknown error'}`;
      logger.error('[CommandSlice]', message);
      notify({ kind: 'error', message });
      return { moved: false, result };
    }

    const remap = result.idRemap;
    if (remap) remapCommandRecord(entry.command, remap);

    set((current) => {
      if (area === 'undo') {
        const undoStack = current.undoStack.slice(0, -1).map((item) => remapEntry(item, remap));
        const redoBase = result.skipped ? current.redoStack : [entry, ...current.redoStack];
        const redoStack = redoBase.map((item) => remapEntry(item, remap));
        return { undoStack, redoStack };
      }
      const redoStack = current.redoStack.slice(1).map((item) => remapEntry(item, remap));
      const undoBase = result.skipped
        ? current.undoStack
        : [...current.undoStack, entry].slice(-UNDO_STACK_LIMIT);
      const undoStack = undoBase.map((item) => remapEntry(item, remap));
      return { undoStack, redoStack };
    });

    const warningsText = summarizeWarnings(result);
    if (result.skipped) {
      notify({
        kind: 'warning',
        message: warningsText || `${verb} skipped: the affected items no longer exist.`,
      });
    } else if (result.warnings && result.warnings.length > 0) {
      notify({ kind: 'warning', message: `${verb} of "${entry.label}" finished with warnings: ${warningsText}` });
    } else {
      notify({ kind: 'success', message: `${verb}: ${entry.label}` });
    }

    persistStacks(get().undoStack, get().redoStack);
    return { moved: true, result };
  };

  const pushEntry = (entry: HistoryEntry) => {
    set((state) => ({
      undoStack: [...state.undoStack, entry].slice(-UNDO_STACK_LIMIT),
      redoStack: [],
    }));
    persistStacks(get().undoStack, get().redoStack);
  };

  return {
    undoStack: [],
    redoStack: [],
    isCommandRunning: false,
    historyToast: null,

    showHistoryToast: (toast) => notify(toast),

    dismissHistoryToast: () => set({ historyToast: null }),

    executeCommand: async (command: Command | CommandRecord, options?: ExecuteCommandOptions): Promise<CommandResult> => {
      if (get().isCommandRunning) {
        return { ok: false, error: 'Another action is still running. Try again in a moment.' };
      }

      let record: CommandRecord | null = null;
      let legacy: Command | null = null;
      let label = options?.label;

      if (isRecord(command)) {
        record = command;
      } else if (typeof command.toRecord === 'function') {
        record = command.toRecord();
        label = label ?? command.label;
      } else {
        legacy = command;
        label = label ?? command.label;
      }

      const entry: HistoryEntry = {
        id: createEntryId(),
        label: label || (record ? defaultLabelForRecord(record) : 'Action'),
        timestamp: Date.now(),
        command: record ?? { type: 'legacy', payload: { label: label || 'Action' } },
      };

      if (legacy) {
        legacyCommands.set(entry.id, legacy);
      }

      set({ isCommandRunning: true });
      let result: CommandResult;
      try {
        if (record) {
          result = await executeRecord(record, 'forward', context);
        } else if (legacy) {
          try {
            await legacy.execute();
            result = { ok: true };
          } catch (error: unknown) {
            result = { ok: false, error: error instanceof Error ? error.message : String(error) };
          }
        } else {
          result = { ok: false, error: 'Unknown command.' };
        }

        if (!result.ok) {
          if (legacy) legacyCommands.delete(entry.id);
          notify({ kind: 'error', message: `${entry.label} failed: ${result.error || 'Unknown error'}` });
          return result;
        }

        if (result.skipped) {
          if (legacy) legacyCommands.delete(entry.id);
          notify({
            kind: 'warning',
            message: summarizeWarnings(result) || `${entry.label} was skipped: the affected items no longer exist.`,
          });
          return result;
        }

        if (result.idRemap) {
          get().undoStack.forEach((item) => remapCommandRecord(item.command, result.idRemap));
          remapCommandRecord(entry.command, result.idRemap);
        }
        if (legacy) legacyCommands.set(entry.id, legacy);
        pushEntry(entry);

        const warningsText = summarizeWarnings(result);
        const notable = options?.notable ?? isNotableRecord(record ?? entry.command);
        if (result.warnings && result.warnings.length > 0) {
          notify({
            kind: 'warning',
            message: `${entry.label} finished with warnings: ${warningsText}`,
            canUndo: true,
          });
        } else if (notable) {
          notify({ kind: 'success', message: `${entry.label} completed.`, canUndo: true });
        }
        return result;
      } catch (error: unknown) {
        logger.error('[CommandSlice] Unexpected command error:', error);
        notify({
          kind: 'error',
          message: `${entry.label} failed: ${error instanceof Error ? error.message : String(error)}`,
        });
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      } finally {
        set({ isCommandRunning: false });
      }
    },

    recordHistory: (command: CommandRecord, label: string, options?: RecordHistoryOptions) => {
      if (command.type === 'legacy') return;
      const entry: HistoryEntry = {
        id: createEntryId(),
        label,
        timestamp: Date.now(),
        command,
      };
      pushEntry(entry);

      if (options?.silent) return;
      const notable = options?.notable ?? isNotableRecord(command);
      if (notable) {
        notify({ kind: 'success', message: `${label} completed.`, canUndo: true });
      }
    },

    undo: async (): Promise<CommandResult | null> => {
      if (get().isCommandRunning || get().undoStack.length === 0) return null;
      set({ isCommandRunning: true });
      let moved = false;
      let result: CommandResult | null = null;
      try {
        const step = await runStep('undo');
        moved = step.moved;
        result = step.result ?? null;
      } finally {
        set({ isCommandRunning: false });
      }
      if (moved) {
        await get().syncLiveTabs();
      }
      return result;
    },

    redo: async (): Promise<CommandResult | null> => {
      if (get().isCommandRunning || get().redoStack.length === 0) return null;
      set({ isCommandRunning: true });
      let moved = false;
      let result: CommandResult | null = null;
      try {
        const step = await runStep('redo');
        moved = step.moved;
        result = step.result ?? null;
      } finally {
        set({ isCommandRunning: false });
      }
      if (moved) {
        await get().syncLiveTabs();
      }
      return result;
    },

    jumpToHistory: async (location: HistoryLocation): Promise<CommandResult | null> => {
      if (get().isCommandRunning) return null;

      set({ isCommandRunning: true });
      let moved = false;
      let lastResult: CommandResult | null = null;
      try {
        if (location.area === 'undo') {
          const targetLength = Math.max(0, Math.min(location.index + 1, get().undoStack.length));
          let steps = get().undoStack.length - targetLength;
          while (steps > 0) {
            const step = await runStep('undo');
            if (!step.moved) break;
            moved = true;
            lastResult = step.result ?? null;
            steps -= 1;
          }
        } else {
          const steps = Math.max(0, Math.min(location.index + 1, get().redoStack.length));
          for (let i = 0; i < steps; i += 1) {
            const step = await runStep('redo');
            if (!step.moved) break;
            moved = true;
            lastResult = step.result ?? null;
          }
        }
      } finally {
        set({ isCommandRunning: false });
      }

      if (moved) {
        await get().syncLiveTabs();
      }
      return lastResult;
    },

    clearHistory: async (): Promise<void> => {
      set({ undoStack: [], redoStack: [] });
      legacyCommands.clear();
      await clearStoredHistory();
      notify({ kind: 'info', message: 'History cleared.' });
    },

    initHistory: async (): Promise<void> => {
      const loaded = await loadHistory();
      if (loaded.undo.length === 0 && loaded.redo.length === 0) return;
      if (get().undoStack.length > 0 || get().redoStack.length > 0) return;
      set({ undoStack: loaded.undo, redoStack: loaded.redo });
    },
  };
};
