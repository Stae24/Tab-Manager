import { expect, type BrowserContext, type Page, type Worker } from '@playwright/test';
import fs from 'node:fs/promises';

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

export async function seedSettings(sw: Worker, settings: Record<string, unknown>): Promise<void> {
  await sw.evaluate(async (patch) => {
    const current = await chrome.storage.sync.get(['appearanceSettings']);
    await chrome.storage.sync.set({
      appearanceSettings: { ...(current.appearanceSettings ?? {}), ...patch },
    });
  }, settings);
}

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
  const result = await sw.evaluate(async (storageKey) => chrome.storage.local.get([storageKey]), key);
  return result[key] as T | undefined;
}

export async function readSyncSettings(sw: Worker): Promise<Record<string, unknown>> {
  const result = await sw.evaluate(async () => chrome.storage.sync.get(['appearanceSettings']));
  return (result.appearanceSettings ?? {}) as Record<string, unknown>;
}

export async function createTabPage(
  context: BrowserContext,
  title: string,
  body = title
): Promise<Page> {
  const page = await context.newPage();
  const html = `<title>${title}</title><h1>${body}</h1>`;
  await page.goto(`data:text/html,${encodeURIComponent(html)}`);
  return page;
}

export async function getChromeTabs(sw: Worker): Promise<chrome.tabs.Tab[]> {
  return sw.evaluate(async () => chrome.tabs.query({}));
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

export async function closeExtraTabs(sw: Worker): Promise<void> {
  await sw.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    const extras = tabs.filter((tab) => /^data:text\/html/.test(tab.url ?? '')).map((tab) => tab.id).filter((id): id is number => id !== undefined);
    if (extras.length > 0) {
      await chrome.tabs.remove(extras);
    }
  });
}

export function cardForTitle(dashboard: Page, title: string) {
  return dashboard
    .getByText(title, { exact: true })
    .first()
    .locator('xpath=ancestor::div[contains(@class,"group")][1]');
}

export async function hoverCardAction(dashboard: Page, title: string, actionTitle: string): Promise<void> {
  const card = cardForTitle(dashboard, title);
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

export async function getDownloadText(dashboard: Page, trigger: () => Promise<void>): Promise<{ filename: string; content: string }> {
  const downloadPromise = dashboard.waitForEvent('download');
  await trigger();
  const download = await downloadPromise;
  const filename = download.suggestedFilename();
  const filePath = await download.path();
  const content = filePath ? await readDownload(filePath) : '';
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
