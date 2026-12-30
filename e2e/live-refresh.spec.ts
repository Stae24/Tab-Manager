import { expect, test } from './fixtures/extension';
import {
  createTabPage,
  createWindow,
  getChromeTabs,
  groupRealTabs,
  readSessionStorage,
  removeWindow,
  setSessionStorage,
  ungroupTabs,
  waitForTab,
  waitForTitle,
} from './helpers';

test.describe('External browser changes and window state', () => {
  test('81 closing a group outside the extension refreshes the manager UI', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E External Group A');
    await createTabPage(context, 'E2E External Group B');
    await waitForTitle(dashboard, 'E2E External Group A');
    await waitForTitle(dashboard, 'E2E External Group B');

    const tabA = await waitForTab(serviceWorker, (tab) => tab.title === 'E2E External Group A');
    const tabB = await waitForTab(serviceWorker, (tab) => tab.title === 'E2E External Group B');
    if (tabA.id === undefined || tabB.id === undefined) throw new Error('Missing tab ids');
    await groupRealTabs(serviceWorker, [tabA.id, tabB.id], 'E2E External Group');
    await waitForTitle(dashboard, 'E2E External Group');

    await ungroupTabs(serviceWorker, [tabA.id, tabB.id]);

    await expect(dashboard.getByText('E2E External Group', { exact: true })).toHaveCount(0, { timeout: 10_000 });
    await expect(dashboard.getByText('E2E External Group A', { exact: true })).toBeVisible();
    await expect(dashboard.getByText('E2E External Group B', { exact: true })).toBeVisible();
  });

  test('82 closing a browser window removes its sidebar sticky state', async ({ serviceWorker }) => {
    const createdWindowId = await createWindow(serviceWorker, 'about:blank');

    const existing = await readSessionStorage<Record<string, boolean>>(serviceWorker, 'sidebarStickyState');
    const current = existing ?? {};
    await setSessionStorage(serviceWorker, {
      sidebarStickyState: { ...current, [String(createdWindowId)]: true, '987654': true },
    });

    await removeWindow(serviceWorker, createdWindowId);

    await expect.poll(async () => {
      const state = await readSessionStorage<Record<string, boolean>>(serviceWorker, 'sidebarStickyState');
      return Boolean(state && !(String(createdWindowId) in state) && state['987654'] === true);
    }, { timeout: 10_000 }).toBe(true);

    const tabs = await getChromeTabs(serviceWorker);
    expect(tabs.some((tab) => tab.windowId === createdWindowId)).toBe(false);
  });
});
