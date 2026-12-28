import { test, expect, openDashboard } from './fixtures/extension';
import {
  cardForTitle,
  clickSettingsSwitch,
  closeSettings,
  createTabPage,
  expandSettingsSection,
  makeVaultTab,
  openSettings,
  readLocalStorage,
  readSyncSettings,
  seedLocalVault,
  selectSettingsTab,
  waitForTitle,
} from './helpers';

test.describe('Settings, layout, and accessibility', () => {
  test('54 all settings tabs open', async ({ dashboard }) => {
    const pageErrors: string[] = [];
    dashboard.on('pageerror', (error) => pageErrors.push(error.message));

    await openSettings(dashboard);
    for (const tabName of ['Appearance', 'Layout', 'Indicators', 'Behavior', 'Vault', 'Advanced']) {
      await selectSettingsTab(dashboard, tabName);
      expect(await dashboard.getByPlaceholder('Search settings...').isVisible()).toBe(true);
    }

    expect(pageErrors).toEqual([]);
  });

  test('55 layout, indicator, and advanced controls apply immediately and persist', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Density Tab');
    await waitForTitle(dashboard, 'E2E Density Tab');
    await openSettings(dashboard);

    await selectSettingsTab(dashboard, 'Layout');
    await expandSettingsSection(dashboard, 'Tab Density');
    await dashboard.getByRole('button', { name: 'Compact', exact: true }).click();
    await expect(cardForTitle(dashboard, 'E2E Density Tab')).toHaveClass(/py-1/);

    await expandSettingsSection(dashboard, 'UI Scale');
    const scaleSlider = dashboard.getByRole('slider', { name: 'Interface Scale' });
    await scaleSlider.focus();
    await scaleSlider.press('ArrowLeft');
    await expect(dashboard.locator('#dashboard-container')).toHaveAttribute('style', /scale\(0\.95\)/);

    await selectSettingsTab(dashboard, 'Indicators');
    await expandSettingsSection(dashboard, 'Vault Tabs');
    await dashboard.getByRole('button', { name: 'Indicator Style', exact: true }).click();
    await dashboard.getByRole('option', { name: 'Off', exact: true }).click();
    await expect(dashboard.getByText('Preview', { exact: true })).toHaveCount(0);

    await selectSettingsTab(dashboard, 'Advanced');
    await expandSettingsSection(dashboard, 'Header');
    await clickSettingsSwitch(dashboard, 'Show Title');
    await expect(dashboard.getByRole('heading', { name: 'Island Manager' })).toHaveCount(0);

    await expect.poll(async () => {
      const settings = await readSyncSettings(serviceWorker);
      return {
        tabDensity: settings.tabDensity,
        uiScale: settings.uiScale,
        vaultIndicatorStyle: settings.vaultIndicatorStyle,
        showIslandManagerTitle: settings.showIslandManagerTitle,
      };
    }, { timeout: 12_000 }).toEqual({
      tabDensity: 'compact',
      uiScale: 0.95,
      vaultIndicatorStyle: 'off',
      showIslandManagerTitle: false,
    });
  });

  test('56 divider resize persists after reload', async ({ serviceWorker, dashboard }) => {
    const divider = dashboard.locator('#panel-divider');
    await expect(divider).toBeVisible();
    const box = await divider.boundingBox();
    if (!box) throw new Error('Divider is not visible');
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    await dashboard.mouse.move(startX, startY);
    await dashboard.mouse.down();
    await dashboard.mouse.move(startX + 120, startY, { steps: 12 });
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const local = await readLocalStorage<{ dividerPosition?: number }>(serviceWorker, 'ui_settings_local');
      return local?.dividerPosition ?? 50;
    }, { timeout: 12_000 }).not.toBe(50);

    const movedBox = await divider.boundingBox();
    if (!movedBox) throw new Error('Divider is not visible after drag');
    const movedX = movedBox.x + movedBox.width / 2;

    await dashboard.reload();
    await expect(dashboard.locator('#dashboard-container')).toBeVisible();
    await expect.poll(async () => {
      const current = await dashboard.locator('#panel-divider').boundingBox();
      return current ? Math.abs(current.x + current.width / 2 - movedX) : Infinity;
    }, { timeout: 8_000 }).toBeLessThan(6);
  });

  test('57 icon-only buttons and indicators have accessible names', async ({ serviceWorker, context, extensionId }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-a11y-frozen', 'E2E Frozen Vault Tab', 'https://a11y-frozen.test/', { wasFrozen: true }),
    ], { restoreFrozenState: true, showFrozenIndicators: true, vaultSyncEnabled: false });
    const dashboard = await openDashboard(context, extensionId);
    try {
      await expect(dashboard.getByRole('img', { name: 'Frozen tab' }).first()).toBeVisible();

      const missingInDashboard = await dashboard.evaluate(() => {
        const isVisible = (el: Element): boolean => {
          const rect = el.getBoundingClientRect();
          const style = window.getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
        };
        return Array.from(document.querySelectorAll('button'))
          .filter(isVisible)
          .map((button) => ({
            name: (button.getAttribute('aria-label') || button.getAttribute('title') || button.textContent || '').trim(),
            html: button.outerHTML.slice(0, 140),
          }))
          .filter((entry) => entry.name.length === 0);
      });
      expect(missingInDashboard).toEqual([]);

      await openSettings(dashboard);
      for (const tabName of ['Appearance', 'Layout', 'Indicators', 'Behavior', 'Vault', 'Advanced']) {
        await selectSettingsTab(dashboard, tabName);
        const missing = await dashboard.evaluate(() => {
          const isVisible = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            const style = window.getComputedStyle(el);
            return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
          };
          return Array.from(document.querySelectorAll('button'))
            .filter(isVisible)
            .map((button) => ({
              name: (button.getAttribute('aria-label') || button.getAttribute('title') || button.textContent || '').trim(),
              html: button.outerHTML.slice(0, 140),
            }))
            .filter((entry) => entry.name.length === 0);
        });
        expect(missing, `Unnamed buttons on ${tabName} tab`).toEqual([]);
      }

      await closeSettings(dashboard);
      await dashboard.getByTitle('Export or import tabs').click();
      await expect(dashboard.getByRole('dialog')).toBeVisible();
      const missingInDialog = await dashboard.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        if (!dialog) return [];
        return Array.from(dialog.querySelectorAll('button'))
          .map((button) => ({
            name: (button.getAttribute('aria-label') || button.getAttribute('title') || button.textContent || '').trim(),
            html: button.outerHTML.slice(0, 140),
          }))
          .filter((entry) => entry.name.length === 0);
      });
      expect(missingInDialog).toEqual([]);
    } finally {
      await dashboard.close();
    }
  });

  test('58 narrow and full widths stay usable, and theme toggle switches classes', async ({ serviceWorker, dashboard }) => {
    await dashboard.setViewportSize({ width: 1280, height: 800 });
    await expect(dashboard.getByText('Live', { exact: true })).toBeVisible();
    await expect(dashboard.getByText('Vault', { exact: true })).toBeVisible();

    await dashboard.setViewportSize({ width: 420, height: 760 });
    await expect(dashboard.getByRole('button', { name: 'Open settings' })).toBeVisible();
    const narrowOverflow = await dashboard.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(narrowOverflow).toBeLessThanOrEqual(1);

    await openSettings(dashboard);
    const panelBox = await dashboard.locator('div.fixed.right-0.top-0').boundingBox();
    expect(panelBox).not.toBeNull();
    expect((panelBox?.x ?? 0) + (panelBox?.width ?? 0)).toBeLessThanOrEqual(421);
    await closeSettings(dashboard);

    const container = dashboard.locator('#dashboard-container');
    const beforeClass = await container.getAttribute('class');
    const beforeTheme = (await readSyncSettings(serviceWorker)).theme;
    await dashboard.getByRole('button', { name: 'Theme', exact: true }).click();
    await expect.poll(async () => await container.getAttribute('class')).not.toBe(beforeClass);
    await expect.poll(async () => (await readSyncSettings(serviceWorker)).theme, { timeout: 12_000 }).not.toBe(beforeTheme);
  });
});
