import type { Worker } from '@playwright/test';
import { test, expect, openDashboard } from './fixtures/extension';
import {
  createTabPage,
  expandSettingsSection,
  getChromeTabs,
  openSettings,
  readSyncSettings,
  seedLocalVault,
  selectSettingsTab,
} from './helpers';

const CUSTOM_SIDEBAR_HOTKEY = { code: 'KeyY', ctrl: true, meta: true, alt: false, shift: true };
const CUSTOM_MANAGER_HOTKEY = { code: 'KeyU', ctrl: true, meta: true, alt: false, shift: true };

async function managerTabCount(sw: Worker): Promise<number> {
  const tabs = await getChromeTabs(sw);
  return tabs.filter((tab) => tab.url?.includes('/index.html') ?? false).length;
}

test.describe('Hotkeys and manager page', () => {
  test('51 records a new sidebar hotkey in Settings and it works on an open page without reload', async ({ context, serviceWorker, extensionId }) => {
    const page = await createTabPage(context, 'E2E Hotkey Sidebar Page');
    const dashboard = await openDashboard(context, extensionId);
    try {
      await openSettings(dashboard);
      await selectSettingsTab(dashboard, 'Behavior');
      await expandSettingsSection(dashboard, 'Sidebar Actions');

      const recorder = dashboard.getByRole('button', { name: 'Change sidebar toggle hotkey' });
      await recorder.click();
      await recorder.press('Control+Shift+Y');

      await expect.poll(async () => {
        const settings = await readSyncSettings(serviceWorker) as { sidebarToggleHotkey?: unknown };
        return settings.sidebarToggleHotkey;
      }, { timeout: 12_000 }).toEqual(CUSTOM_SIDEBAR_HOTKEY);

      await serviceWorker.evaluate(() => {
        const state = globalThis as unknown as { __sidePanelOpens?: unknown[] };
        state.__sidePanelOpens = [];
        const sidePanel = chrome.sidePanel as unknown as { open: (options: unknown) => Promise<void> };
        sidePanel.open = async (options: unknown) => {
          state.__sidePanelOpens?.push(options);
        };
      });

      await page.bringToFront();
      await expect.poll(async () => {
        await page.bringToFront();
        await page.keyboard.press('Control+Shift+Y');
        await page.waitForTimeout(200);
        return serviceWorker.evaluate(() => {
          const state = globalThis as unknown as { __sidePanelOpens?: unknown[] };
          return state.__sidePanelOpens?.length ?? 0;
        });
      }, { timeout: 10_000, intervals: [600] }).toBeGreaterThan(0);

      expect(await managerTabCount(serviceWorker)).toBe(1);
    } finally {
      await dashboard.close();
    }
  });

  test('52 records a new manager hotkey, opens a manager tab, and ignores the hotkey in a text field', async ({ context, serviceWorker, extensionId }) => {
    await seedLocalVault(serviceWorker, [], {
      focusExistingTab: false,
      autoPinTabManager: false,
      vaultSyncEnabled: false,
    });
    const page = await createTabPage(context, 'E2E Hotkey Manager Page');
    const dashboard = await openDashboard(context, extensionId);
    try {
      await openSettings(dashboard);
      await selectSettingsTab(dashboard, 'Behavior');
      await expandSettingsSection(dashboard, 'Sidebar Actions');

      const recorder = dashboard.getByRole('button', { name: 'Change manager page hotkey' });
      await recorder.click();
      await recorder.press('Control+Shift+U');

      await expect.poll(async () => {
        const settings = await readSyncSettings(serviceWorker) as { managerPageHotkey?: unknown };
        return settings.managerPageHotkey;
      }, { timeout: 12_000 }).toEqual(CUSTOM_MANAGER_HOTKEY);

      await page.bringToFront();
      await expect.poll(async () => {
        await page.bringToFront();
        await page.keyboard.press('Control+Shift+U');
        await page.waitForTimeout(250);
        return managerTabCount(serviceWorker);
      }, { timeout: 12_000, intervals: [700] }).toBe(2);

      const tabs = await getChromeTabs(serviceWorker);
      const managerTabs = tabs.filter((tab) => tab.url?.includes('/index.html') ?? false);
      expect(managerTabs).toHaveLength(2);
      const originalManager = managerTabs.find((tab) => !tab.pinned);
      expect(originalManager).toBeDefined();
      expect(managerTabs.some((tab) => tab.pinned)).toBe(false);

      const beforeInput = await managerTabCount(serviceWorker);
      await page.bringToFront();
      await page.evaluate(() => {
        const input = document.createElement('input');
        input.id = 'hotkey-text-field';
        input.type = 'text';
        document.body.appendChild(input);
        input.focus();
      });
      await page.locator('#hotkey-text-field').fill('typing');
      await page.keyboard.press('Control+Shift+U');
      await page.waitForTimeout(700);
      expect(await managerTabCount(serviceWorker)).toBe(beforeInput);
    } finally {
      await dashboard.close();
    }
  });

  test('53 manager hotkey focuses and pins the existing manager tab', async ({ context, serviceWorker, extensionId }) => {
    await seedLocalVault(serviceWorker, [], {
      focusExistingTab: true,
      autoPinTabManager: true,
      managerPageHotkey: CUSTOM_MANAGER_HOTKEY,
      vaultSyncEnabled: false,
    });
    const page = await createTabPage(context, 'E2E Manager Focus Page');
    const dashboard = await openDashboard(context, extensionId);
    try {
      await page.bringToFront();
      await expect.poll(async () => {
        await page.bringToFront();
        await page.keyboard.press('Control+Shift+U');
        await page.waitForTimeout(200);
        const tabs = await getChromeTabs(serviceWorker);
        const managers = tabs.filter((tab) => tab.url?.includes('/index.html') ?? false);
        return managers.length === 1 && managers[0].pinned === true && managers[0].active === true;
      }, { timeout: 12_000, intervals: [600] }).toBe(true);
    } finally {
      await dashboard.close();
    }
  });
});
