import type { Worker } from '@playwright/test';
import { test, expect, openDashboard } from './fixtures/extension';
import {
  cardForTitle,
  createTabPage,
  dragTo,
  getChromeTabs,
  hoverCardActionInPanel,
  makeVaultTab,
  readLocalStorage,
  rightClickCardAction,
  seedLocalVault,
  waitForTab,
  waitForTitle,
} from './helpers';
import type { Page } from '@playwright/test';

type StoredHistoryEntry = {
  id: string;
  label: string;
  timestamp: number;
  command?: { type?: string };
};

type StoredHistoryBucket = {
  version?: number;
  undo?: StoredHistoryEntry[];
  redo?: StoredHistoryEntry[];
};

async function readHistoryBuckets(sw: Worker): Promise<Array<{ key: string; value: StoredHistoryBucket }>> {
  return sw.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    return Object.entries(all)
      .filter(([key]) => key.startsWith('undo_history_v1_window_'))
      .map(([key, value]) => ({ key, value: value as { version?: number; undo?: unknown[]; redo?: unknown[] } }));
  }) as Promise<Array<{ key: string; value: StoredHistoryBucket }>>;
}

async function closeLiveTabFromCard(dashboard: Page, title: string): Promise<void> {
  const card = cardForTitle(dashboard, title);
  await card.hover();
  await card.getByTitle('Close Tab').click();
}

test.describe('Undo and redo', () => {
  test('83 closing a tab can be undone and redone from the sidebar', async ({ context, serviceWorker, dashboard }) => {
    const tabPage = await createTabPage(context, 'E2E Undo Close');
    const tabUrl = tabPage.url();
    await waitForTitle(dashboard, 'E2E Undo Close');
    const originalTab = await waitForTab(serviceWorker, (tab) => tab.url === tabUrl);

    await closeLiveTabFromCard(dashboard, 'E2E Undo Close');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.id === originalTab.id);
    }, { timeout: 10_000 }).toBe(false);

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();

    const restored = await waitForTab(serviceWorker, (tab) => tab.url === tabUrl);
    expect(restored.id).not.toBe(originalTab.id);
    await expect(dashboard.locator('#live-dropzone').getByText(restored.title || tabUrl, { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    const redoButton = dashboard.getByTestId('sidebar-redo');
    await expect(redoButton).toBeEnabled({ timeout: 10_000 });
    await redoButton.click();

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.url === tabUrl);
    }, { timeout: 10_000 }).toBe(false);
  });

  test('84 keyboard shortcuts undo and redo, but are ignored in a text field', async ({ context, serviceWorker, dashboard }) => {
    const tabPage = await createTabPage(context, 'E2E Shortcut Undo');
    const tabUrl = tabPage.url();
    await waitForTitle(dashboard, 'E2E Shortcut Undo');
    await closeLiveTabFromCard(dashboard, 'E2E Shortcut Undo');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.url === tabUrl);
    }, { timeout: 10_000 }).toBe(false);

    await dashboard.bringToFront();
    await dashboard.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await dashboard.keyboard.press('Control+z');
    const restored = await waitForTab(serviceWorker, (tab) => tab.url === tabUrl);
    await expect(dashboard.locator('#live-dropzone').getByText(restored.title || tabUrl, { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    const searchInput = dashboard.getByPlaceholder('Search tabs...');
    await searchInput.focus();
    await dashboard.keyboard.press('Control+Shift+z');
    await dashboard.waitForTimeout(500);
    expect((await getChromeTabs(serviceWorker)).some((tab) => tab.url === tabUrl)).toBe(true);

    await dashboard.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await dashboard.keyboard.press('Control+Shift+z');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.url === tabUrl);
    }, { timeout: 10_000 }).toBe(false);
  });

  test('85 moving a tab to the vault can be undone as one batch', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [], { vaultSyncEnabled: false });
    const dashboard = await openDashboard(context, extensionId);
    try {
      const tabPage = await createTabPage(context, 'E2E Move Vault Undo');
      const tabUrl = tabPage.url();
      await waitForTitle(dashboard, 'E2E Move Vault Undo');
      const originalTab = await waitForTab(serviceWorker, (tab) => tab.url === tabUrl);

      await dragTo(dashboard, cardForTitle(dashboard, 'E2E Move Vault Undo'), dashboard.locator('#vault-dropzone'));

      await expect.poll(async () => {
        const vault = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
        return vault?.some((item) => item.title === 'E2E Move Vault Undo') ?? false;
      }, { timeout: 12_000 }).toBe(true);
      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        return tabs.some((tab) => tab.id === originalTab.id);
      }, { timeout: 10_000 }).toBe(false);

      const undoButton = dashboard.getByTestId('sidebar-undo');
      await expect(undoButton).toBeEnabled({ timeout: 10_000 });
      await undoButton.click();

      const restored = await waitForTab(serviceWorker, (tab) => tab.url === tabUrl && tab.id !== originalTab.id);
      await expect.poll(async () => {
        const vault = await readLocalStorage<unknown[]>(serviceWorker, 'vault_local');
        return vault?.length ?? 0;
      }, { timeout: 10_000 }).toBe(0);
      await expect(dashboard.locator('#live-dropzone').getByText(restored.title || tabUrl, { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    } finally {
      await dashboard.close();
    }
  });

  test('86 undoing a vault delete from the toast restores and persists the item', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-undo-1', 'E2E Vault Undo Item', 'https://vault-undo.test/'),
    ]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('E2E Vault Undo Item', { exact: true })).toBeVisible({ timeout: 10_000 });
      await hoverCardActionInPanel(dashboard, '#vault-dropzone', 'E2E Vault Undo Item', 'Delete from Vault');
      await expect(dashboard.getByText('E2E Vault Undo Item', { exact: true })).toHaveCount(0, { timeout: 10_000 });
      await expect.poll(async () => {
        const vault = await readLocalStorage<unknown[]>(serviceWorker, 'vault_local');
        return vault?.length ?? 0;
      }).toBe(0);

      const toast = dashboard.getByTestId('history-toast');
      await expect(toast).toContainText('Remove from vault completed', { timeout: 10_000 });
      await toast.getByRole('button', { name: 'Undo', exact: true }).click();

      await expect(dashboard.getByText('E2E Vault Undo Item', { exact: true })).toBeVisible({ timeout: 10_000 });
      await expect.poll(async () => {
        const vault = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
        return vault?.some((item) => item.title === 'E2E Vault Undo Item') ?? false;
      }, { timeout: 10_000 }).toBe(true);

      await dashboard.reload();
      await dashboard.waitForLoadState('domcontentloaded');
      await expect(dashboard.getByText('E2E Vault Undo Item', { exact: true })).toBeVisible({ timeout: 10_000 });
      await expect.poll(async () => {
        const vault = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
        return vault?.some((item) => item.title === 'E2E Vault Undo Item') ?? false;
      }).toBe(true);
    } finally {
      await dashboard.close();
    }
  });

  test('87 history popover jumps back one step and clears history', async ({ context, serviceWorker, dashboard }) => {
    const olderPage = await createTabPage(context, 'E2E History Older');
    const olderUrl = olderPage.url();
    const newerPage = await createTabPage(context, 'E2E History Newer');
    const newerUrl = newerPage.url();
    await waitForTitle(dashboard, 'E2E History Older');
    await waitForTitle(dashboard, 'E2E History Newer');

    await closeLiveTabFromCard(dashboard, 'E2E History Older');
    await expect(dashboard.getByText('E2E History Older', { exact: true })).toHaveCount(0, { timeout: 10_000 });
    await closeLiveTabFromCard(dashboard, 'E2E History Newer');
    await expect(dashboard.getByText('E2E History Newer', { exact: true })).toHaveCount(0, { timeout: 10_000 });

    await dashboard.getByRole('button', { name: 'History' }).click();
    const menu = dashboard.getByRole('menu', { name: 'Action history' });
    await expect(menu).toBeVisible();
    const undoEntries = menu.getByRole('button', { name: /Close tab/ });
    await expect(undoEntries).toHaveCount(2);
    await undoEntries.last().click();

    const restoredNewer = await waitForTab(serviceWorker, (tab) => tab.url === newerUrl);
    await expect(dashboard.locator('#live-dropzone').getByText(restoredNewer.title || newerUrl, { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.url === olderUrl);
    }).toBe(false);

    await dashboard.getByRole('button', { name: 'History' }).click();
    await expect(dashboard.getByRole('menu', { name: 'Action history' })).toBeVisible();
    await dashboard.getByTitle('Clear history').click();

    await expect(dashboard.getByTestId('sidebar-undo')).toBeDisabled({ timeout: 10_000 });
    await expect(dashboard.getByTestId('sidebar-redo')).toBeDisabled();
    await expect(dashboard.getByRole('menu', { name: 'Action history' })).toContainText('No actions yet');
  });

  test('88 undo history survives a dashboard reload', async ({ context, serviceWorker, dashboard }) => {
    const tabPage = await createTabPage(context, 'E2E Persist Undo');
    const tabUrl = tabPage.url();
    await waitForTitle(dashboard, 'E2E Persist Undo');
    await closeLiveTabFromCard(dashboard, 'E2E Persist Undo');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.url === tabUrl);
    }, { timeout: 10_000 }).toBe(false);

    await expect.poll(async () => {
      const buckets = await readHistoryBuckets(serviceWorker);
      return buckets.some((bucket) =>
        (bucket.value.undo ?? []).some((entry) => entry.label.includes('Close tab'))
      );
    }, { timeout: 10_000 }).toBe(true);

    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();

    const restored = await waitForTab(serviceWorker, (tab) => tab.url === tabUrl);
    await expect(dashboard.locator('#live-dropzone').getByText(restored.title || tabUrl, { exact: true }).first()).toBeVisible({ timeout: 10_000 });
  });

  test('89 undoing a stale action warns, drops the step, and does not reopen a closed tab', async ({ context, serviceWorker, dashboard }) => {
    const tabPage = await createTabPage(context, 'E2E Stale Target');
    const staleUrl = tabPage.url();
    await waitForTitle(dashboard, 'E2E Stale Target');

    await rightClickCardAction(dashboard, 'E2E Stale Target', 'PIN');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.url === staleUrl)?.pinned;
    }, { timeout: 10_000 }).toBe(true);

    await tabPage.close();
    await expect(dashboard.getByText('E2E Stale Target', { exact: true })).toHaveCount(0, { timeout: 10_000 });

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();

    const toast = dashboard.getByTestId('history-toast');
    await expect(toast).toContainText(/no longer exists|skipped/i, { timeout: 10_000 });
    await expect(dashboard.getByTestId('sidebar-undo')).toBeDisabled({ timeout: 10_000 });
    expect((await getChromeTabs(serviceWorker)).some((tab) => tab.url === staleUrl)).toBe(false);
  });

  test('90 grouping loose tabs can be undone and redone', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Group Undo One');
    await createTabPage(context, 'E2E Group Undo Two');
    await waitForTitle(dashboard, 'E2E Group Undo One');
    await waitForTitle(dashboard, 'E2E Group Undo Two');

    const getGroupedIds = async (): Promise<number[]> => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs
        .filter((tab) => tab.title?.startsWith('E2E Group Undo'))
        .map((tab) => tab.groupId);
    };

    await expect(dashboard.getByTitle(/Group 2 ungrouped tabs/)).toBeVisible({ timeout: 10_000 });
    await dashboard.getByTitle(/Group 2 ungrouped tabs/).click();
    await expect.poll(async () => {
      const groups = await getGroupedIds();
      return groups.length === 2 && groups[0] >= 0 && groups[0] === groups[1];
    }, { timeout: 10_000 }).toBe(true);

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();
    await expect.poll(async () => {
      const groups = await getGroupedIds();
      return groups.length === 2 && groups.every((groupId) => groupId === -1);
    }, { timeout: 10_000 }).toBe(true);

    const redoButton = dashboard.getByTestId('sidebar-redo');
    await expect(redoButton).toBeEnabled({ timeout: 10_000 });
    await redoButton.click();
    await expect.poll(async () => {
      const groups = await getGroupedIds();
      return groups.length === 2 && groups[0] >= 0 && groups[0] === groups[1];
    }, { timeout: 10_000 }).toBe(true);
  });

  test('91 undoing after a restored tab remaps earlier steps to its new ID', async ({ context, serviceWorker, dashboard }) => {
    const tabPage = await createTabPage(context, 'E2E Remap Pin');
    const tabUrl = tabPage.url();
    await waitForTitle(dashboard, 'E2E Remap Pin');
    const original = await waitForTab(serviceWorker, (tab) => tab.url === tabUrl);

    await rightClickCardAction(dashboard, 'E2E Remap Pin', 'PIN');
    await expect.poll(async () => {
      const tab = (await getChromeTabs(serviceWorker)).find((item) => item.url === tabUrl);
      return tab?.pinned;
    }, { timeout: 10_000 }).toBe(true);

    await closeLiveTabFromCard(dashboard, 'E2E Remap Pin');
    await expect.poll(async () => {
      return (await getChromeTabs(serviceWorker)).some((tab) => tab.url === tabUrl);
    }, { timeout: 10_000 }).toBe(false);

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();

    const restored = await waitForTab(serviceWorker, (tab) => tab.url === tabUrl);
    expect(restored.id).not.toBe(original.id);
    expect(restored.pinned).toBe(true);
    await expect(dashboard.getByTestId('history-toast')).toContainText('Undo: Close tab', { timeout: 10_000 });

    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();
    await expect.poll(async () => {
      const tab = (await getChromeTabs(serviceWorker)).find((item) => item.url === tabUrl);
      return tab?.pinned;
    }, { timeout: 10_000 }).toBe(false);
    await expect(dashboard.getByTestId('history-toast')).toContainText('Undo: Pin tab', { timeout: 10_000 });
    await expect(undoButton).toBeDisabled({ timeout: 10_000 });
  });
});
