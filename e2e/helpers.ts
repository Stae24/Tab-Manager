import { expect, type BrowserContext, type Locator, type Page, type Worker } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import LZString from 'lz-string';

type BackgroundServices = {
  tabService: {
    ungroupTab: (tabIds: number | number[]) => Promise<void>;
    getSearchTabs: (scope: 'current' | 'all') => Promise<chrome.tabs.Tab[]>;
    createWindowWithUrl: (url: string) => Promise<{ windowId: number; tabId: number } | null>;
    removeWindow: (windowId: number) => Promise<void>;
  };
  storageService: {
    getLocal: (keys: string[] | null) => Promise<Record<string, unknown>>;
    setLocal: (items: object) => Promise<void>;
    getSync: (keys: string[] | null) => Promise<Record<string, unknown>>;
    setSync: (items: object) => Promise<void>;
    getSession: (keys: string[] | null) => Promise<Record<string, unknown>>;
    setSession: (items: object) => Promise<void>;
  };
};

export type SeedVaultTab = {
  id: string;
  title: string;
  url: string;
  favicon: string;
  savedAt: number;
  originalId: number;
  wasPinned?: boolean;
  wasMuted?: boolean;
  wasFrozen?: boolean;
};

export type SeedVaultGroup = {
  id: string;
  title: string;
  color: string;
  collapsed: boolean;
  tabs: SeedVaultTab[];
  savedAt: number;
  originalId: number;
};

export const makeVaultTab = (id: string, title: string, url: string, extra: Partial<SeedVaultTab> = {}): SeedVaultTab => ({
  id,
  title,
  url,
  favicon: '',
  savedAt: 1,
  originalId: 1,
  ...extra,
});

export const makeVaultGroup = (id: string, title: string, tabs: SeedVaultTab[]): SeedVaultGroup => ({
  id,
  title,
  color: 'blue',
  collapsed: false,
  tabs,
  savedAt: 1,
  originalId: 1,
});

export async function seedLocalVault(
  sw: Worker,
  items: Array<SeedVaultTab | SeedVaultGroup>,
  settings: Record<string, unknown> = {}
): Promise<void> {
  await sw.evaluate(async ({ vault, settingsPatch }) => {
    const current = await chrome.storage.sync.get(['appearanceSettings']);
    await chrome.storage.sync.set({
      appearanceSettings: { ...(current.appearanceSettings ?? {}), vaultSyncEnabled: false, ...settingsPatch },
    });
    await chrome.storage.local.set({ vault_local: vault });
  }, { vault: items, settingsPatch: settings });
}

export async function readLocalStorage<T>(sw: Worker, key: string): Promise<T | undefined> {
  const result = await sw.evaluate(async (storageKey) => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    return services.storageService.getLocal([storageKey]);
  }, key);
  return result[key] as T | undefined;
}

export async function readSyncSettings(sw: Worker): Promise<Record<string, unknown>> {
  const result = await sw.evaluate(async () => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    return services.storageService.getSync(['appearanceSettings']);
  });
  return (result.appearanceSettings ?? {}) as Record<string, unknown>;
}

export async function readSyncStorage<T>(sw: Worker, key: string): Promise<T | undefined> {
  const result = await sw.evaluate(async (storageKey) => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    return services.storageService.getSync([storageKey]);
  }, key);
  return result[key] as T | undefined;
}

export async function readSessionStorage<T>(sw: Worker, key: string): Promise<T | undefined> {
  const result = await sw.evaluate(async (storageKey) => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    return services.storageService.getSession([storageKey]);
  }, key);
  return result[key] as T | undefined;
}

export async function setSessionStorage(sw: Worker, items: Record<string, unknown>): Promise<void> {
  await sw.evaluate(async (sessionItems) => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    await services.storageService.setSession(sessionItems);
  }, items);
}

function collectTitlesFromVaultItem(item: unknown): string[] {
  if (Array.isArray(item)) {
    const title = typeof item[1] === 'string' ? [item[1]] : [];
    const tabs = Array.isArray(item[8]) ? item[8].flatMap(collectTitlesFromVaultItem) : [];
    return [...title, ...tabs];
  }
  if (item && typeof item === 'object') {
    const entry = item as { title?: unknown; tabs?: unknown };
    const title = typeof entry.title === 'string' ? [entry.title] : [];
    const tabs = Array.isArray(entry.tabs) ? entry.tabs.flatMap(collectTitlesFromVaultItem) : [];
    return [...title, ...tabs];
  }
  return [];
}

function collectVaultTitles(parsed: unknown): string[] {
  if (Array.isArray(parsed)) return parsed.flatMap(collectTitlesFromVaultItem);
  if (parsed && typeof parsed === 'object') {
    const items = (parsed as { items?: unknown }).items;
    if (Array.isArray(items)) return items.flatMap(collectTitlesFromVaultItem);
  }
  return [];
}

export async function readSyncVaultTitles(sw: Worker): Promise<string[]> {
  const meta = await readSyncStorage<{ chunkCount?: number; chunkKeys?: string[] }>(sw, 'vault_meta');
  if (!meta) return [];
  const chunkKeys = meta.chunkKeys?.length
    ? meta.chunkKeys
    : Array.from({ length: meta.chunkCount ?? 0 }, (_, index) => `vault_chunk_${index}`);
  const chunks: string[] = [];
  for (const key of chunkKeys) {
    const chunk = await readSyncStorage<string>(sw, key);
    if (typeof chunk === 'string') chunks.push(chunk);
  }
  const json = LZString.decompressFromUTF16(chunks.join(''));
  if (!json) return [];
  return collectVaultTitles(JSON.parse(json) as unknown);
}

export async function openSettings(dashboard: Page): Promise<void> {
  await dashboard.getByRole('button', { name: 'Open settings' }).click();
  await expect(dashboard.getByPlaceholder('Search settings...')).toBeVisible();
}

export async function closeSettings(dashboard: Page): Promise<void> {
  await dashboard
    .locator('div.fixed.right-0.top-0')
    .getByRole('button', { name: 'Close settings', exact: true })
    .click();
}

export async function selectSettingsTab(dashboard: Page, tabName: string): Promise<void> {
  await dashboard.getByRole('button', { name: tabName, exact: true }).click();
}

export async function expandSettingsSection(dashboard: Page, sectionTitle: string): Promise<void> {
  const section = dashboard.getByRole('button', { name: sectionTitle, exact: true });
  if ((await section.getAttribute('aria-expanded')) !== 'true') {
    await section.click();
  }
  await expect(section).toHaveAttribute('aria-expanded', 'true');
}

export async function clickSettingsSwitch(dashboard: Page, label: string): Promise<void> {
  await dashboard.getByRole('switch', { name: label, exact: true }).click();
}

const E2E_PAGE_URL_PREFIX = 'https://e2e-tab.test/';
let pageSequence = 0;

const buildTestPageHtml = (title: string, body: string): string => `<title>${title}</title><h1>${body}</h1>`;

export async function routeHtmlPage(
  context: BrowserContext,
  url: string,
  title: string,
  body = title
): Promise<void> {
  await context.route(url, async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/html', body: buildTestPageHtml(title, body) });
  });
}

export async function createTabPage(
  context: BrowserContext,
  title: string,
  body = title
): Promise<Page> {
  const page = await context.newPage();
  pageSequence += 1;
  const url = `${E2E_PAGE_URL_PREFIX}${pageSequence}-${Date.now()}.html`;
  await routeHtmlPage(context, url, title, body);
  await page.goto(url);
  return page;
}

export async function getChromeTabs(sw: Worker): Promise<chrome.tabs.Tab[]> {
  return sw.evaluate(async () => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    return services.tabService.getSearchTabs('all');
  });
}

export async function ungroupTabs(sw: Worker, tabIds: number[]): Promise<void> {
  await sw.evaluate(async (ids) => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    await services.tabService.ungroupTab(ids);
  }, tabIds);
}

export async function createWindow(sw: Worker, url: string): Promise<number> {
  const created = await sw.evaluate(async (pageUrl) => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    return services.tabService.createWindowWithUrl(pageUrl);
  }, url);
  if (!created || typeof created.windowId !== 'number') {
    throw new Error('Could not create a browser window');
  }
  return created.windowId;
}

export async function removeWindow(sw: Worker, windowId: number): Promise<void> {
  await sw.evaluate(async (id) => {
    const services = (globalThis as unknown as { __tabManagerServices: BackgroundServices }).__tabManagerServices;
    await services.tabService.removeWindow(id);
  }, windowId);
}

export async function waitForTab(
  sw: Worker,
  predicate: (tab: chrome.tabs.Tab) => boolean,
  message = 'expected tab not found'
): Promise<chrome.tabs.Tab> {
  let matched: chrome.tabs.Tab | undefined;
  await expect.poll(async () => {
    const tabs = await getChromeTabs(sw);
    matched = tabs.find(predicate);
    return Boolean(matched);
  }, { message, timeout: 10_000 }).toBe(true);
  return matched as chrome.tabs.Tab;
}

export function cardForTitle(dashboard: Page, title: string) {
  return dashboard
    .getByText(title, { exact: true })
    .first()
    .locator('xpath=ancestor::div[contains(@class,"group")][1]');
}

export function cardForTitleInPanel(dashboard: Page, panelSelector: string, title: string) {
  return dashboard
    .locator(panelSelector)
    .getByText(title, { exact: true })
    .first()
    .locator('xpath=ancestor::div[contains(@class,"group")][1]');
}

export async function hoverCardAction(dashboard: Page, title: string, actionTitle: string): Promise<void> {
  const card = cardForTitle(dashboard, title);
  await card.hover();
  await card.getByTitle(actionTitle).click();
}

export async function hoverCardActionInPanel(
  dashboard: Page,
  panelSelector: string,
  title: string,
  actionTitle: string
): Promise<void> {
  const card = cardForTitleInPanel(dashboard, panelSelector, title);
  await card.hover();
  await card.getByTitle(actionTitle).click();
}

export async function rightClickCardAction(dashboard: Page, title: string, actionText: string): Promise<void> {
  await dashboard.getByText(title, { exact: true }).first().click({ button: 'right' });
  await dashboard.getByRole('button', { name: actionText, exact: true }).click();
}

export async function saveLiveTabToVault(dashboard: Page, title: string): Promise<void> {
  await hoverCardAction(dashboard, title, 'Save to Vault');
}

export async function openTransferDialog(dashboard: Page): Promise<void> {
  await dashboard.getByTitle('Export or import tabs').click();
  await expect(dashboard.getByRole('dialog')).toBeVisible();
}

export async function pasteImportAndPreview(dashboard: Page, content: string): Promise<void> {
  await dashboard.getByRole('tab', { name: 'Import' }).click();
  await dashboard.getByLabel('Paste shared export').fill(content);
  await dashboard.getByRole('button', { name: 'Preview pasted text' }).click();
}

export async function readDownload(downloadPath: string): Promise<string> {
  return fs.readFile(downloadPath, 'utf8');
}

export async function getDownload(
  dashboard: Page,
  trigger: () => Promise<void>
): Promise<{ filename: string; content: string; path: string | null }> {
  const downloadPromise = dashboard.waitForEvent('download');
  await trigger();
  const download = await downloadPromise;
  const filename = download.suggestedFilename();
  const filePath = await download.path();
  const content = filePath ? await readDownload(filePath) : '';
  return { filename, content, path: filePath };
}

export async function getDownloadText(dashboard: Page, trigger: () => Promise<void>): Promise<{ filename: string; content: string }> {
  const { filename, content } = await getDownload(dashboard, trigger);
  return { filename, content };
}

export function buildTransferDocument(items: {
  live?: unknown[];
  vault?: unknown[];
}): string {
  return JSON.stringify({
    format: 'tab-manager-transfer',
    version: 1,
    exportedAt: '',
    ...(items.live ? { live: { items: items.live } } : {}),
    ...(items.vault ? { vault: { items: items.vault } } : {}),
  });
}

export async function waitForTitle(dashboard: Page, title: string, timeout = 10_000): Promise<void> {
  await expect(dashboard.getByText(title).first()).toBeVisible({ timeout });
}

export async function groupRealTabs(
  sw: Worker,
  tabIds: number[],
  groupTitle: string,
  color: chrome.tabGroups.Color = 'blue'
): Promise<number> {
  const groupId = await sw.evaluate(async (ids) => chrome.tabs.group({ tabIds: ids as [number, ...number[]] }), tabIds);
  await sw.evaluate(async ({ groupId: id, title, groupColor }) => {
    await chrome.tabGroups.update(id, { title, color: groupColor });
  }, { groupId, title: groupTitle, groupColor: color });
  return groupId;
}

export async function dragTo(
  page: Page,
  source: Locator,
  target: Locator | { x: number; y: number },
  options: { cancel?: boolean } = {}
): Promise<void> {
  const from = await source.boundingBox();
  if (!from) throw new Error('Drag source is not visible');

  let toX: number;
  let toY: number;
  if ('boundingBox' in target) {
    const box = await target.boundingBox();
    if (!box) throw new Error('Drag target is not visible');
    toX = box.x + box.width / 2;
    toY = box.y + box.height / 2;
  } else {
    toX = target.x;
    toY = target.y;
  }

  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const dx = toX - startX;
  const dy = toY - startY;
  const distance = Math.hypot(dx, dy) || 1;
  const nudgeX = (dx / distance) * 12;
  const nudgeY = (dy / distance) * 12;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + nudgeX, startY + nudgeY, { steps: 5 });
  await page.mouse.move(toX, toY, { steps: 18 });
  if (options.cancel) {
    await page.keyboard.press('Escape');
  }
  await page.mouse.up();
}

const SYNC_ITEM_MAX_BYTES = 8192;
const SYNC_ITEM_BUFFER_BYTES = 16;

const getStorageBytes = (key: string, value: unknown): number => {
  const serialized = JSON.stringify(value) ?? '';
  let valueBytes = Buffer.byteLength(serialized, 'utf8');
  for (let i = 0; i < serialized.length; i += 1) {
    const code = serialized.charCodeAt(i);
    if (code === 0x3c || code === 0x3e || code === 0x26) {
      valueBytes += 5;
    } else if (code === 0x2028 || code === 0x2029) {
      valueBytes += 3;
    }
  }
  return Buffer.byteLength(key, 'utf8') + valueBytes;
};

function createSyncVaultChunks(compressed: string): { chunks: string[]; keys: string[] } {
  const chunks: string[] = [];
  const keys: string[] = [];
  let offset = 0;
  let chunkIndex = 0;

  while (offset < compressed.length) {
    const key = `vault_chunk_${chunkIndex}`;
    const maxBytes = SYNC_ITEM_MAX_BYTES - SYNC_ITEM_BUFFER_BYTES;
    let low = offset;
    let high = compressed.length;
    let bestEnd = offset;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const chunk = compressed.slice(offset, mid);
      if (getStorageBytes(key, chunk) <= maxBytes) {
        bestEnd = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (bestEnd === offset) bestEnd = offset + 1;
    chunks.push(compressed.slice(offset, bestEnd));
    keys.push(key);
    offset = bestEnd;
    chunkIndex += 1;
  }

  return { chunks, keys };
}

export type SyncVaultPayload = {
  meta: Record<string, unknown>;
  data: Record<string, unknown>;
  bytes: number;
};

export function buildSyncVaultPayload(items: Array<SeedVaultTab | SeedVaultGroup>): SyncVaultPayload {
  const raw = JSON.stringify(items);
  const compressed = LZString.compressToUTF16(raw);
  const checksum = createHash('sha256').update(raw, 'utf8').digest('hex');
  const { chunks, keys } = createSyncVaultChunks(compressed);
  const meta = {
    version: 3,
    chunkCount: chunks.length,
    chunkKeys: keys,
    checksum,
    timestamp: Date.now(),
    compressed: true,
    compressionTier: 'full',
    minified: false,
    domainDedup: false,
  };
  const data: Record<string, unknown> = { vault_meta: meta };
  chunks.forEach((chunk, index) => {
    data[keys[index]] = chunk;
  });
  const bytes = Object.entries(data).reduce((sum, [key, value]) => sum + getStorageBytes(key, value), 0);
  return { meta, data, bytes };
}

export function makeRandomVaultTabs(count: number, randomPathLength = 64): SeedVaultTab[] {
  const tabs: SeedVaultTab[] = [];
  for (let i = 0; i < count; i += 1) {
    const random = createHash('sha256').update(`quota-${i}`).digest('base64url').slice(0, randomPathLength);
    tabs.push(makeVaultTab(
      `vault-quota-${i}`,
      `Quota Tab ${i} ${random.slice(0, 12)}`,
      `https://quota-${i}.test/${random}`,
      { savedAt: i + 1, originalId: i + 1 }
    ));
  }
  return tabs;
}

export function buildSyncVaultForTargetBytes(targetBytes: number, randomPathLength = 64): SyncVaultPayload {
  const pool = makeRandomVaultTabs(1200, randomPathLength);
  let low = 1;
  let high = pool.length;
  let best: SyncVaultPayload | null = null;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const payload = buildSyncVaultPayload(pool.slice(0, mid));
    if (payload.bytes <= targetBytes) {
      best = payload;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (!best) throw new Error(`Could not build a sync vault under ${targetBytes} bytes`);
  return best;
}

export async function seedSyncVault(
  sw: Worker,
  payloadOrItems: SyncVaultPayload | Array<SeedVaultTab | SeedVaultGroup>,
  settings: Record<string, unknown> = {}
): Promise<SyncVaultPayload> {
  const payload = Array.isArray(payloadOrItems) ? buildSyncVaultPayload(payloadOrItems) : payloadOrItems;
  await sw.evaluate(async ({ data, settingsPatch }) => {
    const all = await chrome.storage.sync.get(null);
    const oldKeys = Object.keys(all).filter((key) => key === 'vault_meta' || key.startsWith('vault_chunk_') || key === 'vault_diff');
    if (oldKeys.length > 0) await chrome.storage.sync.remove(oldKeys);
    const current = await chrome.storage.sync.get(['appearanceSettings']);
    const existing = current.appearanceSettings && typeof current.appearanceSettings === 'object'
      ? current.appearanceSettings as Record<string, unknown>
      : {};
    await chrome.storage.sync.set({
      appearanceSettings: { ...existing, vaultSyncEnabled: true, ...settingsPatch },
      ...data,
    });
  }, { data: payload.data, settingsPatch: settings });
  return payload;
}

export async function getSyncVaultStats(sw: Worker): Promise<{
  vaultBytes: number;
  available: number;
  percent: number;
  syncEnabled: boolean;
  meta: Record<string, unknown> | undefined;
}> {
  return sw.evaluate(async () => {
    const metaResult = await chrome.storage.sync.get(['vault_meta']);
    const meta = metaResult.vault_meta as { chunkKeys?: string[] } | undefined;
    const chunkKeys = Array.isArray(meta?.chunkKeys) ? meta.chunkKeys : [];
    const vaultBytes = chunkKeys.length > 0
      ? await chrome.storage.sync.getBytesInUse(['vault_meta', ...chunkKeys])
      : 0;
    const settingsBytes = await chrome.storage.sync.getBytesInUse(['appearanceSettings', 'dividerPosition', 'showVault', 'vaultSyncEnabled', 'settingsPanelWidth']);
    const available = 102400 - settingsBytes;
    const percent = available > 0 ? Math.round((vaultBytes / available) * 100) : 100;
    const settings = await chrome.storage.sync.get(['appearanceSettings']);
    const appearance = settings.appearanceSettings as Record<string, unknown> | undefined;
    return {
      vaultBytes,
      available,
      percent,
      syncEnabled: appearance?.vaultSyncEnabled !== false,
      meta: meta as Record<string, unknown> | undefined,
    };
  });
}
