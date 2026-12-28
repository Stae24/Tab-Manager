import { test, expect } from './fixtures/extension';

test.describe('Tab Manager extension', () => {
  test('loads the dashboard in a real Chrome extension context', async ({ dashboard }) => {
    await expect(dashboard.locator('#dashboard-container')).toBeVisible();
    await expect(dashboard.getByText('Live', { exact: true })).toBeVisible();
    await expect(dashboard.getByText('Vault', { exact: true })).toBeVisible();
    await expect(dashboard.getByPlaceholder('Search tabs...')).toBeVisible();
  });

  test('syncs a real tab and saves it to the vault across reload', async ({ context, dashboard }) => {
    const extraPage = await context.newPage();
    try {
      await extraPage.goto('data:text/html,<title>E2E Alpha</title><h1>E2E Alpha</h1>');
      await expect(dashboard.getByText('E2E Alpha')).toBeVisible({ timeout: 10_000 });

      const card = dashboard
        .getByText('E2E Alpha')
        .first()
        .locator('xpath=ancestor::div[contains(@class,"group")][1]');
      await card.hover();
      await card.getByTitle('Save to Vault').click();

      await expect(dashboard.getByText('E2E Alpha')).toHaveCount(2, { timeout: 10_000 });

      await dashboard.reload();
      await dashboard.waitForLoadState('domcontentloaded');
      await expect(dashboard.getByText('E2E Alpha')).toHaveCount(2, { timeout: 10_000 });
    } finally {
      await extraPage.close();
    }
  });

  test('enters search mode for a live tab query', async ({ dashboard }) => {
    const input = dashboard.getByPlaceholder('Search tabs...');
    await input.fill('E2E');

    await expect(dashboard.getByText('Search Mode')).toBeVisible();
  });
});
