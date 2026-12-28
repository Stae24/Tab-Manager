import { test, expect, openDashboard } from './fixtures/extension';
import {
  cardForTitle,
  createTabPage,
  hoverCardAction,
  makeVaultGroup,
  makeVaultTab,
  readLocalStorage,
  routeHtmlPage,
  saveLiveTabToVault,
  seedLocalVault,
  waitForTab,
  waitForTitle,
} from './helpers';

test.describe('Vault', () => {
  test('26 save live tab to vault persists across reload', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Vault Persist');
    await waitForTitle(dashboard, 'E2E Vault Persist');
    await saveLiveTabToVault(dashboard, 'E2E Vault Persist');
    await expect(dashboard.getByText('E2E Vault Persist', { exact: true })).toHaveCount(2, { timeout: 10_000 });
    await expect.poll(async () => {
      const vault = await readLocalStorage<Array<{ title?: string; tabs?: Array<{ title?: string }> }>>(
        serviceWorker,
        'vault_local'
      );
      return vault?.some((item) =>
        item.title === 'E2E Vault Persist' || item.tabs?.some((tab) => tab.title === 'E2E Vault Persist')
      ) ?? false;
    }).toBe(true);

    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.getByText('E2E Vault Persist', { exact: true })).toHaveCount(2, { timeout: 10_000 });
  });

  test('27 seeded vault item appears in Vault panel on startup', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [makeVaultTab('vault-seeded-1', 'Vault Seeded Item', 'https://seeded.test/')]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('Vault Seeded Item', { exact: true })).toBeVisible({ timeout: 10_000 });
    } finally {
      await dashboard.close();
    }
  });

  test('28 restore vault item opens a real tab', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [makeVaultTab('vault-restore-1', 'Vault Restore Item', 'https://restore-e2e.test/')]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('Vault Restore Item', { exact: true })).toBeVisible();
      await routeHtmlPage(context, 'https://restore-e2e.test/', 'Restore E2E');
      await hoverCardAction(dashboard, 'Vault Restore Item', 'Open in Window');
      await waitForTab(serviceWorker, (tab) => tab.url === 'https://restore-e2e.test/');
    } finally {
      await dashboard.close();
    }
  });

  test('29 Delete from Vault removes item and persists reload', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [makeVaultTab('vault-delete-1', 'Vault Delete Item', 'https://delete.test/')]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('Vault Delete Item', { exact: true })).toBeVisible();
      await hoverCardAction(dashboard, 'Vault Delete Item', 'Delete from Vault');
      await expect(dashboard.getByText('Vault Delete Item', { exact: true })).toHaveCount(0);
      await expect.poll(async () => (await readLocalStorage<unknown[]>(serviceWorker, 'vault_local'))?.length).toBe(0);

      await dashboard.reload();
      await dashboard.waitForLoadState('domcontentloaded');
      await expect(dashboard.getByText('Vault Delete Item', { exact: true })).toHaveCount(0);
    } finally {
      await dashboard.close();
    }
  });

  test('30 Add Group creates a vault group', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, []);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await dashboard.getByTitle('Add Group').click();
      await expect.poll(async () => {
        const vault = await readLocalStorage<Array<{ id: string }>>(serviceWorker, 'vault_local');
        return vault?.length === 1 && vault[0].id.startsWith('vault-group-new-');
      }).toBe(true);
    } finally {
      await dashboard.close();
    }
  });

  test('31 Delete Empty Groups removes a seeded empty group', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-group-empty-1', 'Empty E2E Group', []),
      makeVaultTab('vault-keep-1', 'Vault Kept Item', 'https://keep.test/'),
    ]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('Empty E2E Group', { exact: true })).toBeVisible();
      await dashboard.getByTitle('Delete Empty Groups').click();
      await expect(dashboard.getByText('Empty E2E Group', { exact: true })).toHaveCount(0);
      await expect(dashboard.getByText('Vault Kept Item', { exact: true })).toBeVisible();
    } finally {
      await dashboard.close();
    }
  });

  test('32 Delete Duplicates removes duplicate saved entries', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-dup-1', 'Vault Duplicate', 'https://duplicate-e2e.test/'),
      makeVaultTab('vault-dup-2', 'Vault Duplicate Copy', 'https://duplicate-e2e.test/'),
      makeVaultTab('vault-unique-1', 'Vault Unique', 'https://unique-e2e.test/'),
    ]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('Vault Duplicate Copy', { exact: true })).toBeVisible();
      await dashboard.locator('#vault-dropzone').getByTitle('Delete Duplicates').click();
      await expect(dashboard.getByText('Vault Duplicate Copy', { exact: true })).toHaveCount(0);
      await expect(dashboard.getByText('Vault Duplicate', { exact: true })).toBeVisible();
      await expect(dashboard.getByText('Vault Unique', { exact: true })).toBeVisible();
      await expect.poll(async () => {
        const vault = await readLocalStorage<Array<{ url?: string }>>(serviceWorker, 'vault_local');
        return vault?.filter((item) => item.url === 'https://duplicate-e2e.test/').length;
      }).toBe(1);
    } finally {
      await dashboard.close();
    }
  });

  test('33 Sort Groups to Top orders groups before loose tabs', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-loose-so-1', 'Vault Loose Sort', 'https://loose-sort.test/'),
      makeVaultGroup('vault-group-sort-1', 'Vault Group Sort', [
        makeVaultTab('vault-group-tab-1', 'Vault Grouped Tab', 'https://grouped-sort.test/'),
      ]),
    ]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('Vault Group Sort').first()).toBeVisible();
      await dashboard.locator('#vault-dropzone').getByTitle('Sort Groups to Top').click();

      await expect.poll(async () => {
        const groupBox = await dashboard.getByText('Vault Group Sort').first().boundingBox();
        const looseBox = await dashboard.getByText('Vault Loose Sort').first().boundingBox();
        return groupBox && looseBox ? groupBox.y < looseBox.y : false;
      }).toBe(true);
    } finally {
      await dashboard.close();
    }
  });

  test('34 Unsave from Vault removes matching saved entry', async ({ serviceWorker, context, extensionId }) => {
    const tabPage = await createTabPage(context, 'E2E Unsave Live');
    const tabUrl = tabPage.url();
    await seedLocalVault(serviceWorker, [makeVaultTab('vault-unsave-1', 'E2E Unsave Live', tabUrl)]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await waitForTitle(dashboard, 'E2E Unsave Live');
      await expect(dashboard.getByText('E2E Unsave Live', { exact: true })).toHaveCount(2);
      await hoverCardAction(dashboard, 'E2E Unsave Live', 'Unsave from Vault');
      await expect(dashboard.getByText('E2E Unsave Live', { exact: true })).toHaveCount(1, { timeout: 10_000 });
      await expect.poll(async () => (await readLocalStorage<unknown[]>(serviceWorker, 'vault_local'))?.length).toBe(0);
    } finally {
      await dashboard.close();
    }
  });

  test('35 restoring vault tab preserves pinned hint', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-pin-1', 'Vault Pinned Restore', 'https://pinned-restore.test/', { wasPinned: true }),
    ]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await routeHtmlPage(context, 'https://pinned-restore.test/', 'Pinned Restore E2E');
      await hoverCardAction(dashboard, 'Vault Pinned Restore', 'Open in Window');
      const tab = await waitForTab(serviceWorker, (item) => item.url === 'https://pinned-restore.test/');
      await expect.poll(async () => {
        const tabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
        return tabs.find((item) => item.id === tab.id)?.pinned;
      }).toBe(true);
    } finally {
      await dashboard.close();
    }
  });
});
