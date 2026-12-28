import { test, expect } from './fixtures/extension';
import { openTransferDialog, readSyncSettings } from './helpers';

test.describe('Dashboard shell', () => {
  test('01 loads the dashboard in a real extension context', async ({ dashboard }) => {
    await expect(dashboard.locator('#dashboard-container')).toBeVisible();
    await expect(dashboard.getByText('Live', { exact: true })).toBeVisible();
    await expect(dashboard.getByText('Vault', { exact: true })).toBeVisible();
    await expect(dashboard.getByPlaceholder('Search tabs...')).toBeVisible();
  });

  test('02 Vault toggle hides and restores the Vault panel', async ({ dashboard }) => {
    const toggle = dashboard.getByRole('button', { name: /Vault ON/ });
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(dashboard.getByRole('button', { name: /Vault OFF/ })).toBeVisible();
    await expect(dashboard.getByText('Vault', { exact: true })).toHaveCount(0);

    await dashboard.getByRole('button', { name: /Vault OFF/ }).click();
    await expect(dashboard.getByText('Vault', { exact: true })).toBeVisible();
  });

  test('03 Theme toggle switches dashboard dark/light state', async ({ serviceWorker, dashboard }) => {
    const initialTheme = (await readSyncSettings(serviceWorker)).theme;
    await dashboard.getByRole('button', { name: /Theme/ }).click();
    await expect.poll(async () => (await readSyncSettings(serviceWorker)).theme).not.toBe(initialTheme);
  });

  test('04 Transfer dialog opens and closes on Escape', async ({ dashboard }) => {
    await openTransferDialog(dashboard);
    await expect(dashboard.getByRole('tab', { name: 'Export' })).toHaveAttribute('aria-selected', 'true');
    await dashboard.keyboard.press('Escape');
    await expect(dashboard.getByRole('dialog')).toHaveCount(0);
  });
});
