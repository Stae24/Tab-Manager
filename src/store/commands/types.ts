import type { Island, Tab, VaultItem, LiveItem } from '../../types/index';
import type { StoreState } from '../types';

export interface Command {
  execute(): Promise<void>;
  undo(): Promise<void>;
  label: string;
  toRecord?(): CommandRecord;
}

export type CommandFactory = (...args: unknown[]) => Command;

export interface MoveTabParams {
  tabId: number;
  fromIndex: number;
  toIndex: number;
  fromGroupId: number;
  toGroupId: number;
  fromWindowId: number;
  toWindowId: number;
  /** Group metadata so undo/redo can recreate a group Chrome dissolved when it became empty. */
  fromGroup?: GroupDescriptor;
  toGroup?: GroupDescriptor;
}

export interface MoveIslandParams {
  islandId: number;
  fromIndex: number;
  toIndex: number;
  fromWindowId: number;
  toWindowId: number;
}

export interface CommandFingerprint {
  url?: string;
  title?: string;
}

export interface TabRestoreSnapshot {
  title: string;
  url: string;
  favicon?: string;
  pinned?: boolean;
  muted?: boolean;
  discarded?: boolean;
  active?: boolean;
  index?: number;
  windowId?: number;
  group?: {
    key: string;
    title: string;
    color: string;
    collapsed?: boolean;
  } | null;
}

export interface TabRestoreEntry {
  snapshot: TabRestoreSnapshot;
  currentTabId: number | null;
  historyTabId?: number | null;
}

export interface VaultDiffChange {
  before: VaultItem;
  after: VaultItem;
}

export interface VaultDiffRemoved {
  item: VaultItem;
  index: number;
}

export interface VaultDiffPayload {
  added: VaultItem[];
  removed: VaultDiffRemoved[];
  changed: VaultDiffChange[];
  orderBefore?: string[];
  orderAfter?: string[];
}

export interface GroupDescriptor {
  title: string;
  color: string;
  collapsed?: boolean;
}

export interface UngroupEntry {
  tabId: number;
  groupKey?: string;
  group: GroupDescriptor | null;
  groupId?: number | null;
}

export type CommandRecord =
  | {
      type: 'move-tab';
      payload: MoveTabParams & { fingerprint?: CommandFingerprint };
    }
  | {
      type: 'move-island';
      payload: MoveIslandParams & { fingerprint?: CommandFingerprint };
    }
  | {
      type: 'vault-diff';
      payload: VaultDiffPayload;
    }
  | {
      type: 'close-tabs';
      payload: { tabs: TabRestoreEntry[] };
    }
  | {
      type: 'add-tabs';
      payload: { tabs: TabRestoreEntry[] };
    }
  | {
      type: 'tab-property';
      payload: {
        tabId: number;
        property: 'pinned' | 'muted';
        before: boolean;
        after: boolean;
        fingerprint?: CommandFingerprint;
      };
    }
  | {
      type: 'freeze-tabs';
      payload: { tabIds: number[] };
    }
  | {
      type: 'group-tabs';
      payload: {
        tabIds: number[];
        group: GroupDescriptor;
        groupId: number | null;
      };
    }
  | {
      type: 'ungroup-tabs';
      payload: { tabs: UngroupEntry[] };
    }
  | {
      type: 'rename-group';
      payload: { groupId: number; before: string; after: string };
    }
  | {
      type: 'collapse-group';
      payload: { groupId: number; before: boolean; after: boolean };
    }
  | {
      type: 'order-live';
      payload: { before: string[]; after: string[] };
    }
  | {
      type: 'batch';
      payload: { steps: CommandRecord[] };
    }
  | {
      type: 'legacy';
      payload: { label: string };
    };

export type CommandType = CommandRecord['type'];

export interface HistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  command: CommandRecord;
}

export interface CommandResult {
  ok: boolean;
  warnings?: string[];
  error?: string;
  skipped?: boolean;
  idRemap?: Record<string, string>;
}

export interface CommandContext {
  get: () => StoreState;
  set: (partial: Partial<StoreState>) => void;
}

export interface HistoryToastState {
  id: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  message: string;
  canUndo?: boolean;
}

export type HistoryLocation = {
  area: 'undo' | 'redo';
  index: number;
};

export type HistoryPayloadItem = VaultItem | LiveItem | Island | Tab;
