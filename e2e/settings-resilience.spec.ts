import { test, expect, openDashboard } from './fixtures/extension';
import { makeVaultTab, openTransferDialog, readSyncSettings, seedLocalVault, seedSettings } from './helpers';

async function openSettings(dashboard: import('@playwright/test').Page): Promise<void> {
  await dashboard.locator('button:has(svg.lucide-settings)').first().click();
  await expect(dashboard.getByPlaceholder('Search settings...')).toBeVisible();
}

test.describe('Settings and resilience', () => {
  test('45 settings panel opens from the header', async ({ dashboard }) => {
    await openSettings(dashboard);
    await expect(dashboard.getByRole('button', { name: 'Appearance' })).toBeVisible();
  });

  test('46 Ocean theme selection persists to sync storage', async ({ serviceWorker, dashboard }) => {
    await openSettings(dashboard);
    await dashboard.getByRole('button', { name: 'Appearance' }).click();
    await dashboard.getByText('Color Themes', { exact: true }).first().click();
    await dashboard.getByText('Ocean', { exact: true }).click();

    await expect.poll(async () => (await readSyncSettings(serviceWorker)).theme).toBe('ocean');
  });

  test('47 settings search finds Show Panel Name', async ({ dashboard }) => {
    await openSettings(dashboard);
    await dashboard.getByPlaceholder('Search settings...').fill('Show Panel Name');
    await expect(dashboard.getByText('Show Panel Name').first()).toBeVisible();
  });

  test('48 settings panel closes with backdrop click', async ({ dashboard }) => {
    await openSettings(dashboard);
    await dashboard.mouse.click(5, 5);
    await expect(dashboard.getByPlaceholder('Search settings...')).toHaveCount(0);
  });

  test('49 corrupt sync vault falls back to local backup', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [makeVaultTab('vault-backup-1', 'E2E Backup Vault Item', 'https://backup.test/')], { vaultSyncEnabled: true });
    await serviceWorker.evaluate(async () => {
      const current = await chrome.storage.sync.get(['appearanceSettings']);
      await chrome.storage.sync.set({
        appearanceSettings: { ...(current.appearanceSettings as object), vaultSyncEnabled: true },
        vault_meta: { version: 3, chunkCount: 1, chunkKeys: ['vault_chunk_0'], checksum: 'bad', timestamp: 1, minified: false },
        vault_chunk_0: 'corrupted-compressed-data',
      });
    });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByText('E2E Backup Vault Item', { exact: true })).toBeVisible({ timeout: 10_000 });
    } finally {
      await dashboard.close();
    }
  });

  test('50 seeded Show Panel Name off hides panel heading', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [], { showPanelName: false });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.locator('#dashboard-container')).toBeVisible();
      await expect(dashboard.getByText('Live', { exact: true })).toHaveCount(0);
      await expect(dashboard.getByText('Vault', { exact: true })).toHaveCount(0);
    } finally {
      await dashboard.close();
    }
  });


});
