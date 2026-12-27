import type {
  Island,
  LiveItem,
  Tab,
  VaultIsland,
  VaultItem,
  VaultTab
} from '../types/index';
import { normalizeConnectionUrl } from './urlNormalization';

export const TRANSFER_FORMAT = 'tab-manager-transfer';
export const TRANSFER_VERSION = 1;
export const TRANSFER_FILE_SUFFIX = '.tabmanager.json';

export const MAX_TRANSFER_BYTES = 10 * 1024 * 1024;
export const MAX_TRANSFER_TABS = 20000;
export const MAX_TRANSFER_GROUPS = 2000;
const MAX_TRANSFER_TITLE_LENGTH = 2000;
const MAX_TRANSFER_URL_LENGTH = 32768;

export const TRANSFER_GROUP_COLORS = [
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange'
] as const;

export type TransferGroupColor = (typeof TRANSFER_GROUP_COLORS)[number];
export type TransferExportSource = 'live' | 'vault' | 'both';

export interface TransferTab {
  title: string;
  url: string;
  pinned?: boolean;
  muted?: boolean;
  discarded?: boolean;
}

export interface TransferGroup {
  title: string;
  color: TransferGroupColor;
  collapsed?: boolean;
  tabs: TransferTab[];
}

export type TransferItem = TransferTab | TransferGroup;

export interface TransferSection {
  items: TransferItem[];
}

export interface TransferDocument {
  format: typeof TRANSFER_FORMAT;
  version: number;
  exportedAt: string;
  live?: TransferSection;
  vault?: TransferSection;
}

export interface TransferItemCounts {
  groups: number;
  tabs: number;
}

export interface TransferStats {
  live: TransferItemCounts;
  vault: TransferItemCounts;
  groups: number;
  tabs: number;
}

export type TransferIssueCode =
  | 'legacy-format'
  | 'invalid-entry'
  | 'invalid-url'
  | 'omitted-tabs'
  | 'omitted-groups'
  | 'truncated-title';

export interface TransferIssue {
  code: TransferIssueCode;
  count: number;
  message: string;
}

export interface ParsedTransfer {
  document: TransferDocument;
  stats: TransferStats;
  issues: TransferIssue[];
  isLegacy: boolean;
}

export type TransferParseResult =
  | { ok: true; value: ParsedTransfer }
  | { ok: false; error: string };

export interface TransferRestoreSettings {
  restorePinnedState: boolean;
  restoreMutedState: boolean;
  restoreFrozenState: boolean;
}

export interface PlannedWindowGroup {
  type: 'group';
  title: string;
  color: TransferGroupColor;
  collapsed: boolean;
  tabs: TransferTab[];
}

export interface PlannedWindowTab {
  type: 'tab';
  tab: TransferTab;
}

export type WindowImportStep = PlannedWindowGroup | PlannedWindowTab;

export interface WindowImportPlan {
  steps: WindowImportStep[];
  totalTabs: number;
  totalGroups: number;
  skippedUnsupportedTabs: number;
  skippedGroups: number;
  extractedPinnedTabs: number;
}

export function isTransferGroup(item: TransferItem): item is TransferGroup {
  return 'tabs' in item && Array.isArray(item.tabs);
}

export function normalizeTransferGroupColor(color: unknown): TransferGroupColor {
  if (typeof color === 'string' && (TRANSFER_GROUP_COLORS as readonly string[]).includes(color)) {
    return color as TransferGroupColor;
  }
  return 'grey';
}

function setHint(target: TransferTab, key: 'pinned' | 'muted' | 'discarded', value: boolean): void {
  if (value) target[key] = true;
}

function isVaultTab(tab: Tab | VaultTab): tab is VaultTab {
  return 'savedAt' in tab;
}

function toTransferTab(tab: Tab | VaultTab): TransferTab {
  const transferTab: TransferTab = {
    title: tab.title ?? '',
    url: tab.url ?? ''
  };

  if (isVaultTab(tab)) {
    setHint(transferTab, 'pinned', tab.wasPinned === true);
    setHint(transferTab, 'muted', tab.wasMuted === true);
    setHint(transferTab, 'discarded', tab.wasFrozen === true);
  } else {
    setHint(transferTab, 'pinned', tab.pinned === true);
    setHint(transferTab, 'muted', tab.muted === true);
    setHint(transferTab, 'discarded', tab.discarded === true);
  }

  return transferTab;
}

function toTransferGroup(group: Island | VaultIsland): TransferGroup {
  const transferGroup: TransferGroup = {
    title: group.title ?? '',
    color: normalizeTransferGroupColor(group.color),
    tabs: (group.tabs ?? []).map(toTransferTab)
  };

  if (group.collapsed) {
    transferGroup.collapsed = true;
  }

  return transferGroup;
}

export function liveItemsToTransferItems(live: LiveItem[]): TransferItem[] {
  return live.map((item): TransferItem => {
    if ('tabs' in item && Array.isArray(item.tabs)) {
      return toTransferGroup(item as Island);
    }
    return toTransferTab(item as Tab);
  });
}

export function vaultItemsToTransferItems(vault: VaultItem[]): TransferItem[] {
  return vault.map((item): TransferItem => {
    if ('tabs' in item && Array.isArray(item.tabs)) {
      return toTransferGroup(item as VaultIsland);
    }
    return toTransferTab(item as VaultTab);
  });
}

export interface BuildTransferDocumentOptions {
  live?: LiveItem[];
  vault?: VaultItem[];
  exportedAt?: Date;
}

export function buildTransferDocument(options: BuildTransferDocumentOptions): TransferDocument {
  const document: TransferDocument = {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    exportedAt: (options.exportedAt ?? new Date()).toISOString()
  };

  if (options.live !== undefined) {
    document.live = { items: liveItemsToTransferItems(options.live) };
  }
  if (options.vault !== undefined) {
    document.vault = { items: vaultItemsToTransferItems(options.vault) };
  }

  return document;
}

export function serializeTransferDocument(document: TransferDocument): string {
  return JSON.stringify(document, null, 2);
}

export function countTransferItems(items: TransferItem[]): TransferItemCounts {
  let groups = 0;
  let tabs = 0;

  for (const item of items) {
    if (isTransferGroup(item)) {
      groups += 1;
      tabs += item.tabs.length;
    } else {
      tabs += 1;
    }
  }

  return { groups, tabs };
}

export function getTransferStats(document: TransferDocument): TransferStats {
  const live = countTransferItems(document.live?.items ?? []);
  const vault = countTransferItems(document.vault?.items ?? []);
  return {
    live,
    vault,
    groups: live.groups + vault.groups,
    tabs: live.tabs + vault.tabs
  };
}

export function getTransferItems(document: TransferDocument): TransferItem[] {
  return [
    ...(document.live?.items ?? []),
    ...(document.vault?.items ?? [])
  ];
}

export function collectTransferTabs(items: TransferItem[]): TransferTab[] {
  const tabs: TransferTab[] = [];
  for (const item of items) {
    if (isTransferGroup(item)) {
      tabs.push(...item.tabs);
    } else {
      tabs.push(item);
    }
  }
  return tabs;
}

export function countDuplicateTransferTabs(items: TransferItem[], existingUrls: Iterable<string>): number {
  const existing = new Set<string>();
  for (const url of existingUrls) {
    const key = normalizeConnectionUrl(url);
    if (key) existing.add(key);
  }

  let count = 0;
  for (const tab of collectTransferTabs(items)) {
    const key = normalizeConnectionUrl(tab.url);
    if (key && existing.has(key)) {
      count += 1;
    }
  }
  return count;
}

export function getLocalDateStamp(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTransferFileName(
  source: TransferExportSource,
  extension: string,
  date: Date = new Date()
): string {
  const sourceLabel = source === 'both' ? 'all' : source;
  return `tab-manager-${sourceLabel}-${getLocalDateStamp(date)}${extension}`;
}

export type TransferUrlKind = 'web' | 'file' | 'about' | 'browser';

const BROWSER_INTERNAL_SCHEMES = new Set(['chrome', 'edge', 'brave', 'opera', 'vivaldi']);
const ALLOWED_URL_SCHEMES = new Set([
  'http',
  'https',
  'file',
  'about',
  ...BROWSER_INTERNAL_SCHEMES
]);

function extractScheme(url: string): string | null {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url);
  return match ? match[1].toLowerCase() : null;
}

export function getTransferUrlKind(url: string): TransferUrlKind | null {
  if (typeof url !== 'string') return null;

  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_TRANSFER_URL_LENGTH) return null;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;

  const scheme = extractScheme(trimmed);
  if (!scheme || !ALLOWED_URL_SCHEMES.has(scheme)) return null;

  if (scheme === 'http' || scheme === 'https') {
    try {
      const parsed = new URL(trimmed);
      if (!parsed.hostname) return null;
      return 'web';
    } catch {
      return null;
    }
  }

  if (scheme === 'file') {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'file:' && parsed.pathname.length > 1 ? 'file' : null;
    } catch {
      return null;
    }
  }

  if (scheme === 'about') {
    return /^about:[^\s]+$/i.test(trimmed) ? 'about' : null;
  }

  return /^[a-zA-Z][a-zA-Z0-9+.-]*:[^\s]+$/.test(trimmed) ? 'browser' : null;
}

export function isWindowRestorableTransferUrl(url: string): boolean {
  const kind = getTransferUrlKind(url);
  return kind === 'web' || kind === 'file' || kind === 'about';
}

export function sanitizeTransferUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return getTransferUrlKind(trimmed) ? trimmed : null;
}

function safeTitle(value: unknown, collector: IssueCollector): string {
  if (typeof value !== 'string') return '';
  if (value.length <= MAX_TRANSFER_TITLE_LENGTH) return value;
  collector.add('truncated-title', 1);
  return value.slice(0, MAX_TRANSFER_TITLE_LENGTH);
}

class IssueCollector {
  private readonly counts = new Map<TransferIssueCode, number>();

  add(code: TransferIssueCode, count = 1): void {
    if (count <= 0) return;
    this.counts.set(code, (this.counts.get(code) ?? 0) + count);
  }

  list(): TransferIssue[] {
    const issues: TransferIssue[] = [];
    const order: TransferIssueCode[] = [
      'legacy-format',
      'invalid-entry',
      'invalid-url',
      'omitted-tabs',
      'omitted-groups',
      'truncated-title'
    ];

    for (const code of order) {
      const count = this.counts.get(code) ?? 0;
      if (count === 0) continue;

      let message = '';
      switch (code) {
        case 'legacy-format':
          message = 'Converted from an older Tab Manager export.';
          break;
        case 'invalid-entry':
          message = `${count} malformed ${count === 1 ? 'entry was' : 'entries were'} skipped.`;
          break;
        case 'invalid-url':
          message = `${count} ${count === 1 ? 'tab was' : 'tabs were'} skipped because the URL cannot be imported safely.`;
          break;
        case 'omitted-tabs':
          message = `${count} additional ${count === 1 ? 'tab was' : 'tabs were'} omitted because an import can contain at most ${MAX_TRANSFER_TABS} tabs.`;
          break;
        case 'omitted-groups':
          message = `${count} additional ${count === 1 ? 'group was' : 'groups were'} omitted because an import can contain at most ${MAX_TRANSFER_GROUPS} groups.`;
          break;
        case 'truncated-title':
          message = `${count} unusually long ${count === 1 ? 'title was' : 'titles were'} shortened.`;
          break;
      }

      issues.push({ code, count, message });
    }

    return issues;
  }
}

interface ParseBudget {
  tabs: number;
  groups: number;
}

type RawRecord = Record<string, unknown>;

function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTransferTab(
  raw: unknown,
  collector: IssueCollector,
  legacy: boolean
): TransferTab | null {
  if (!isRecord(raw)) {
    collector.add('invalid-entry');
    return null;
  }

  const url = sanitizeTransferUrl(raw.url);
  if (!url) {
    collector.add('invalid-url');
    return null;
  }

  const tab: TransferTab = {
    title: safeTitle(raw.title, collector),
    url
  };

  const pinned = raw.pinned === true || (legacy && raw.wasPinned === true);
  const muted = raw.muted === true || (legacy && raw.wasMuted === true);
  const discarded = raw.discarded === true || (legacy && raw.wasFrozen === true);

  setHint(tab, 'pinned', pinned);
  setHint(tab, 'muted', muted);
  setHint(tab, 'discarded', discarded);

  return tab;
}

function parseTransferItems(
  rawItems: unknown[],
  collector: IssueCollector,
  budget: ParseBudget,
  legacy: boolean
): TransferItem[] {
  const items: TransferItem[] = [];

  for (const raw of rawItems) {
    if (!isRecord(raw)) {
      collector.add('invalid-entry');
      continue;
    }

    const rawTabs = raw.tabs;
    if (Array.isArray(rawTabs)) {
      if (budget.groups >= MAX_TRANSFER_GROUPS) {
        collector.add('omitted-groups');
        budget.tabs += rawTabs.length;
        continue;
      }

      budget.groups += 1;

      const tabs: TransferTab[] = [];
      for (const rawTab of rawTabs) {
        if (budget.tabs >= MAX_TRANSFER_TABS) {
          collector.add('omitted-tabs');
          continue;
        }

        const tab = parseTransferTab(rawTab, collector, legacy);
        if (tab) {
          budget.tabs += 1;
          tabs.push(tab);
        }
      }

      if (tabs.length === 0 && rawTabs.length > 0) {
        continue;
      }

      const group: TransferGroup = {
        title: safeTitle(raw.title, collector),
        color: normalizeTransferGroupColor(raw.color),
        tabs
      };
      if (raw.collapsed === true) {
        group.collapsed = true;
      }
      items.push(group);
      continue;
    }

    if (budget.tabs >= MAX_TRANSFER_TABS) {
      collector.add('omitted-tabs');
      continue;
    }

    const tab = parseTransferTab(raw, collector, legacy);
    if (tab) {
      budget.tabs += 1;
      items.push(tab);
    }
  }

  return items;
}

function parseCurrentDocument(raw: RawRecord): TransferParseResult {
  if (raw.format !== TRANSFER_FORMAT) {
    return { ok: false, error: "This file isn't a Tab Manager export." };
  }

  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) {
    return { ok: false, error: "This export has an invalid version and can't be imported." };
  }

  if (raw.version > TRANSFER_VERSION) {
    return {
      ok: false,
      error: "This export was made by a newer version of Tab Manager and can't be imported here."
    };
  }

  if (raw.live === undefined && raw.vault === undefined) {
    return { ok: false, error: "This export doesn't contain any Live tabs or Vault sections." };
  }

  for (const section of [raw.live, raw.vault]) {
    if (section === undefined) continue;
    if (!isRecord(section) || !Array.isArray(section.items)) {
      return { ok: false, error: "This export is missing a valid Live tabs or Vault list." };
    }
  }

  const collector = new IssueCollector();
  const budget: ParseBudget = { tabs: 0, groups: 0 };
  const document: TransferDocument = {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString()
  };

  const liveRaw = isRecord(raw.live) && Array.isArray(raw.live.items) ? raw.live.items : undefined;
  const vaultRaw = isRecord(raw.vault) && Array.isArray(raw.vault.items) ? raw.vault.items : undefined;

  if (liveRaw) {
    document.live = { items: parseTransferItems(liveRaw, collector, budget, false) };
  }
  if (vaultRaw) {
    document.vault = { items: parseTransferItems(vaultRaw, collector, budget, false) };
  }

  const stats = getTransferStats(document);
  if (stats.groups + stats.tabs === 0) {
    return { ok: false, error: "This export doesn't contain any tabs or groups." };
  }

  return {
    ok: true,
    value: {
      document,
      stats,
      issues: collector.list(),
      isLegacy: false
    }
  };
}

function parseLegacyDocument(raw: RawRecord): TransferParseResult {
  const hasLive = Array.isArray(raw.islands);
  const hasVault = Array.isArray(raw.vault);
  if (!hasLive && !hasVault) {
    return { ok: false, error: "This file isn't a Tab Manager export." };
  }

  const collector = new IssueCollector();
  collector.add('legacy-format');
  const budget: ParseBudget = { tabs: 0, groups: 0 };
  const document: TransferDocument = {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    exportedAt: new Date().toISOString()
  };

  if (hasLive) {
    document.live = {
      items: parseTransferItems(raw.islands as unknown[], collector, budget, true)
    };
  }
  if (hasVault) {
    document.vault = {
      items: parseTransferItems(raw.vault as unknown[], collector, budget, true)
    };
  }

  const stats = getTransferStats(document);
  if (stats.groups + stats.tabs === 0) {
    return { ok: false, error: "This export doesn't contain any tabs or groups." };
  }

  return {
    ok: true,
    value: {
      document,
      stats,
      issues: collector.list(),
      isLegacy: true
    }
  };
}

function getByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function parseTransferInput(input: string): TransferParseResult {
  if (typeof input !== 'string' || input.trim().length === 0) {
    return { ok: false, error: 'Nothing to import. Paste an export or choose a file.' };
  }

  if (getByteLength(input) > MAX_TRANSFER_BYTES) {
    return {
      ok: false,
      error: `This export is too large. The maximum size is ${Math.round(MAX_TRANSFER_BYTES / (1024 * 1024))} MB.`
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch {
    return {
      ok: false,
      error: "This isn't valid JSON. Make sure you copied the complete export."
    };
  }

  if (!isRecord(raw)) {
    return { ok: false, error: "This file isn't a Tab Manager export." };
  }

  if ('format' in raw) {
    return parseCurrentDocument(raw);
  }

  return parseLegacyDocument(raw);
}

function applyRestoreHints(
  tab: TransferTab,
  settings: TransferRestoreSettings,
  allowPinned: boolean
): TransferTab {
  const result: TransferTab = {
    title: tab.title,
    url: tab.url
  };

  setHint(result, 'pinned', allowPinned && settings.restorePinnedState && tab.pinned === true);
  setHint(result, 'muted', settings.restoreMutedState && tab.muted === true);
  setHint(result, 'discarded', settings.restoreFrozenState && tab.discarded === true);
  return result;
}

export function buildWindowImportPlan(
  items: TransferItem[],
  settings: TransferRestoreSettings
): WindowImportPlan {
  const steps: WindowImportStep[] = [];
  let totalTabs = 0;
  let totalGroups = 0;
  let skippedUnsupportedTabs = 0;
  let skippedGroups = 0;
  let extractedPinnedTabs = 0;

  for (const item of items) {
    if (!isTransferGroup(item)) {
      if (!isWindowRestorableTransferUrl(item.url)) {
        skippedUnsupportedTabs += 1;
        continue;
      }
      steps.push({ type: 'tab', tab: applyRestoreHints(item, settings, true) });
      totalTabs += 1;
      continue;
    }

    const restorable = item.tabs.filter((tab) => isWindowRestorableTransferUrl(tab.url));
    skippedUnsupportedTabs += item.tabs.length - restorable.length;

    if (item.tabs.length === 0) {
      skippedGroups += 1;
      continue;
    }

    if (restorable.length === 0) {
      skippedGroups += 1;
      continue;
    }

    let groupTabs = restorable;

    if (settings.restorePinnedState) {
      const pinnedTabs = restorable.filter((tab) => tab.pinned === true);
      groupTabs = restorable.filter((tab) => tab.pinned !== true);

      for (const pinnedTab of pinnedTabs) {
        steps.push({
          type: 'tab',
          tab: applyRestoreHints(pinnedTab, settings, true)
        });
        totalTabs += 1;
        extractedPinnedTabs += 1;
      }
    }

    if (groupTabs.length === 0) {
      continue;
    }

    const normalizedGroupTabs = groupTabs.map((tab) => applyRestoreHints(tab, settings, false));
    steps.push({
      type: 'group',
      title: item.title,
      color: item.color,
      collapsed: item.collapsed === true,
      tabs: normalizedGroupTabs
    });
    totalGroups += 1;
    totalTabs += normalizedGroupTabs.length;
  }

  return {
    steps,
    totalTabs,
    totalGroups,
    skippedUnsupportedTabs,
    skippedGroups,
    extractedPinnedTabs
  };
}

function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function markdownText(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/([\\[\]])/g, '\\$1');
}

function markdownUrl(value: string): string {
  return value.replace(/[\r\n]+/g, '').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/\s/g, '%20');
}

export function buildCsvList(live: LiveItem[] | undefined, vault: VaultItem[] | undefined): string {
  let content = 'Type,Group,Title,URL\n';

  const appendTab = (type: string, group: string, tab: Tab | VaultTab) => {
    content += `${csvCell(type)},${csvCell(group)},${csvCell(tab.title ?? '')},${csvCell(tab.url ?? '')}\n`;
  };

  for (const item of live ?? []) {
    if ('tabs' in item) {
      for (const tab of item.tabs) appendTab('Live', item.title || 'Untitled Group', tab);
    } else {
      appendTab('Live', 'Ungrouped', item);
    }
  }

  for (const item of vault ?? []) {
    if ('tabs' in item) {
      for (const tab of item.tabs) appendTab('Vault', item.title || 'Untitled Group', tab);
    } else {
      appendTab('Vault', 'Loose Tab', item);
    }
  }

  return content;
}

export function buildMarkdownList(live: LiveItem[] | undefined, vault: VaultItem[] | undefined): string {
  let content = '# Tab Manager Export\n';

  const appendTab = (tab: Tab | VaultTab) => {
    content += `- [${markdownText(tab.title ?? '')}](<${markdownUrl(tab.url ?? '')}>)\n`;
  };

  if (live !== undefined) {
    content += '\n## Live Workspace\n';
    for (const item of live) {
      if ('tabs' in item) {
        content += `### ${markdownText(item.title || 'Untitled Group')}\n`;
        for (const tab of item.tabs) appendTab(tab);
      } else {
        appendTab(item);
      }
    }
  }

  if (vault !== undefined) {
    content += '\n## Vault\n';
    for (const item of vault) {
      if ('tabs' in item) {
        content += `### ${markdownText(item.title || 'Untitled Group')}\n`;
        for (const tab of item.tabs) appendTab(tab);
      } else {
        appendTab(item);
      }
    }
  }

  return content;
}
