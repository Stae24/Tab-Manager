import { expect, test } from './fixtures/extension';
import {
  createTabPage,
  getChromeTabs,
  groupRealTabs,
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

    await serviceWorker.evaluate(async (tabIds) => {
      await chrome.tabs.ungroup(tabIds as [number, ...number[]]);
    }, [tabA.id, tabB.id]);

    await expect(dashboard.getByText('E2E External Group', { exact: true })).toHaveCount(0, { timeout: 10_000 });
    await expect(dashboard.getByText('E2E External Group A', { exact: true })).toBeVisible();
    await expect(dashboard.getByText('E2E External Group B', { exact: true })).toBeVisible();
  });

  test('82 closing a browser window removes its sidebar sticky state', async ({ serviceWorker }) => {
    const createdWindowId = await serviceWorker.evaluate(async () => {
      const windowInfo = await chrome.windows.create({ url: 'about:blank' });
      return windowInfo.id;
    });
    if (createdWindowId === undefined) throw new Error('Could not create a browser window');

    await serviceWorker.evaluate(async (windowId) => {
      const existing = await chrome.storage.session.get(['sidebarStickyState']);
      const current = (existing.sidebarStickyState ?? {}) as Record<string, boolean>;
      await chrome.storage.session.set({
        sidebarStickyState: { ...current, [String(windowId)]: true, '987654': true },
      });
    }, createdWindowId);

    await serviceWorker.evaluate(async (windowId) => {
      await chrome.windows.remove(windowId);
    }, createdWindowId);

    await expect.poll(async () => {
      return serviceWorker.evaluate(async (windowId) => {
        const stored = await chrome.storage.session.get(['sidebarStickyState']);
        const state = stored.sidebarStickyState as Record<string, boolean> | undefined;
        return Boolean(state && !(String(windowId) in state) && state['987654'] === true);
      }, createdWindowId);
    }, { timeout: 10_000 }).toBe(true);

    const tabs = await getChromeTabs(serviceWorker);
    expect(tabs.some((tab) => tab.windowId === createdWindowId)).toBe(false);
  });
});
