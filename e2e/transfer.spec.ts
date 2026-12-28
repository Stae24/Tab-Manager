import { test, expect, openDashboard } from './fixtures/extension';
import {
  buildTransferDocument,
  createTabPage,
  getDownloadText,
  makeVaultTab,
  openTransferDialog,
  pasteImportAndPreview,
  readLocalStorage,
  routeHtmlPage,
  seedLocalVault,
  waitForTab,
  waitForTitle,
} from './helpers';

test.describe('Transfer export and import', () => {
  test('36 export JSON downloads a parseable Tab Manager document', async ({ context, dashboard }) => {
    await createTabPage(context, 'E2E Export JSON');
    await waitForTitle(dashboard, 'E2E Export JSON');
    await openTransferDialog(dashboard);

    const { filename, content } = await getDownloadText(dashboard, async () => {
      await dashboard.getByRole('button', { name: /Download file/ }).click();
    });

    expect(filename).toMatch(/^(live|all)-\d{4}-\d{2}-\d{2}\.tabmanager\.json$/);
    const parsed = JSON.parse(content);
    expect(parsed.format).toBe('tab-manager-transfer');
    expect(parsed.live.items.some((item: { title?: string; tabs?: Array<{ title?: string }> }) =>
      item.title === 'E2E Export JSON' || item.tabs?.some((tab) => tab.title === 'E2E Export JSON')
    )).toBe(true);
  });

  test('37 export CSV downloads a list containing the tab URL', async ({ context, dashboard }) => {
    const page = await createTabPage(context, 'E2E Export CSV');
    await waitForTitle(dashboard, 'E2E Export CSV');
    await openTransferDialog(dashboard);

    const { filename, content } = await getDownloadText(dashboard, async () => {
      await dashboard.getByRole('button', { name: 'CSV', exact: true }).click();
    });

    expect(filename).toMatch(/^(live|all)-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(content.startsWith('\uFEFF')).toBe(true);
    expect(content).toContain('E2E Export CSV');
    expect(content).toContain(page.url().slice(0, 30));
  });

  test('38 export Markdown downloads a list containing the tab title', async ({ context, dashboard }) => {
    await createTabPage(context, 'E2E Export Markdown');
    await waitForTitle(dashboard, 'E2E Export Markdown');
    await openTransferDialog(dashboard);

    const { filename, content } = await getDownloadText(dashboard, async () => {
      await dashboard.getByRole('button', { name: 'Markdown', exact: true }).click();
    });

    expect(filename).toMatch(/^(live|all)-\d{4}-\d{2}-\d{2}\.md$/);
    expect(content).toContain('E2E Export Markdown');
  });

  test('39 vault export omits Live section and uses vault filename', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [makeVaultTab('vault-export-1', 'E2E Vault Export', 'https://vault-export.test/')]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await openTransferDialog(dashboard);
      await dashboard.getByRole('button', { name: /^Vault \d/ }).click();
      const { filename, content } = await getDownloadText(dashboard, async () => {
        await dashboard.getByRole('button', { name: /Download file/ }).click();
      });

      expect(filename).toMatch(/^vault-\d{4}-\d{2}-\d{2}\.tabmanager\.json$/);
      const parsed = JSON.parse(content);
      expect(parsed.live).toBeUndefined();
      expect(parsed.vault.items[0].title).toBe('E2E Vault Export');
    } finally {
      await dashboard.close();
    }
  });

  test('40 importing pasted JSON adds item to the vault', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, []);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await openTransferDialog(dashboard);
      await pasteImportAndPreview(dashboard, buildTransferDocument({
        vault: [{ title: 'E2E Imported Vault Item', url: 'https://imported-e2e.test/' }],
      }));
      await dashboard.getByRole('button', { name: 'Add to vault' }).click();
      await expect(dashboard.getByText('Import complete')).toBeVisible({ timeout: 10_000 });
      await dashboard.getByRole('button', { name: 'Done' }).click();
      await expect(dashboard.getByText('E2E Imported Vault Item', { exact: true })).toBeVisible();
    } finally {
      await dashboard.close();
    }
  });

  test('41 invalid pasted JSON shows a validation error', async ({ dashboard }) => {
    await openTransferDialog(dashboard);
    await pasteImportAndPreview(dashboard, 'not valid json');

    await expect(dashboard.getByRole('alert')).toContainText("This isn't valid JSON");
  });

  test('42 skip-existing import skips duplicate vault tab', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [makeVaultTab('vault-existing-1', 'Existing Vault Tab', 'https://skip-e2e.test/')]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await openTransferDialog(dashboard);
      await pasteImportAndPreview(dashboard, buildTransferDocument({
        vault: [
          { title: 'Existing Vault Tab', url: 'https://skip-e2e.test/' },
          { title: 'New Skipped Import', url: 'https://new-skip.test/' },
        ],
      }));
      await dashboard.getByRole('checkbox', { name: /already in the vault/ }).check();
      await dashboard.getByRole('button', { name: 'Add to vault' }).click();
      await expect(dashboard.getByText('Import complete')).toBeVisible({ timeout: 10_000 });
      await expect(dashboard.getByText('Skipped 1 tab already in the vault.')).toBeVisible();
      await expect.poll(async () => (await readLocalStorage<unknown[]>(serviceWorker, 'vault_local'))?.length).toBe(2);
    } finally {
      await dashboard.close();
    }
  });

  test('43 import to current window opens a real tab', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, []);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await openTransferDialog(dashboard);
      const url = 'https://current-window-e2e.test/';
      await routeHtmlPage(context, url, 'E2E Imported Window Tab');
      await pasteImportAndPreview(dashboard, buildTransferDocument({
        live: [{ title: 'E2E Imported Window Tab', url }],
      }));
      await dashboard.locator('input[name="transfer-import-destination"][value="current-window"]').check();
      await dashboard.getByRole('button', { name: 'Add to current window' }).click();
      await expect(dashboard.getByText('Import complete')).toBeVisible({ timeout: 10_000 });
      await waitForTab(serviceWorker, (tab) => tab.url === url || tab.title === 'E2E Imported Window Tab');
    } finally {
      await dashboard.close();
    }
  });

  test('44 replace vault requires confirmation and replaces existing vault', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [makeVaultTab('vault-old-1', 'Old Vault Item', 'https://old-vault.test/')]);
    const dashboard = await openDashboard(context, extensionId);
    try {
      await openTransferDialog(dashboard);
      await pasteImportAndPreview(dashboard, buildTransferDocument({
        vault: [{ title: 'Replacement Vault Item', url: 'https://new-vault.test/' }],
      }));
      await dashboard.locator('input[name="transfer-import-destination"][value="replace-vault"]').check();
      await dashboard.getByRole('button', { name: 'Replace vault...' }).click();
      const confirm = dashboard.getByRole('alertdialog');
      await expect(confirm).toBeVisible();
      await confirm.getByRole('button', { name: 'Replace vault' }).click();
      await expect(dashboard.getByText(/Import complete|Replaced/)).toBeVisible({ timeout: 10_000 });
      await dashboard.getByRole('button', { name: 'Done' }).click();
      await expect(dashboard.getByText('Replacement Vault Item', { exact: true })).toBeVisible();
      await expect(dashboard.getByText('Old Vault Item', { exact: true })).toHaveCount(0);
    } finally {
      await dashboard.close();
    }
  });
});
