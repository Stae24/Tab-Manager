import { test, expect } from './fixtures/extension';
import { cardForTitle, createTabPage, getChromeTabs, rightClickCardAction, routeHtmlPage, waitForTab, waitForTitle } from './helpers';

test.describe('Live tabs', () => {
  test('05 syncs a newly opened tab into the Live panel', async ({ context, dashboard }) => {
    await createTabPage(context, 'E2E Sync Tab');
    await waitForTitle(dashboard, 'E2E Sync Tab');
  });

  test('06 updates a card title after the tab navigates', async ({ context, dashboard }) => {
    const page = await createTabPage(context, 'E2E Before Nav');
    await waitForTitle(dashboard, 'E2E Before Nav');

    const navigatedUrl = 'https://e2e-tab.test/after-nav.html';
    await routeHtmlPage(context, navigatedUrl, 'E2E After Nav', 'After');
    await page.goto(navigatedUrl);
    await waitForTitle(dashboard, 'E2E After Nav');
    await expect(dashboard.getByText('E2E Before Nav', { exact: true })).toHaveCount(0);
  });

  test('07 removes a card when the tab closes', async ({ context, dashboard }) => {
    const page = await createTabPage(context, 'E2E Closing Tab');
    await waitForTitle(dashboard, 'E2E Closing Tab');

    await page.close();
    await expect(dashboard.getByText('E2E Closing Tab', { exact: true })).toHaveCount(0, { timeout: 10_000 });
  });

  test('08 shows a real Chrome tab group as an island', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Grouped One');
    await createTabPage(context, 'E2E Grouped Two');
    const tabIds = await serviceWorker.evaluate(async () => {
      const tabs = await chrome.tabs.query({});
      return tabs.filter((tab) => tab.title?.startsWith('E2E Grouped')).map((tab) => tab.id as number);
    });
    const groupId = await serviceWorker.evaluate(async (ids) => chrome.tabs.group({ tabIds: ids as [number, ...number[]] }), tabIds);
    await serviceWorker.evaluate(async (gid) => chrome.tabGroups.update(gid as number, { title: 'E2E Island', color: 'blue' }), groupId);

    await waitForTitle(dashboard, 'E2E Island');
    await expect(dashboard.getByText('E2E Grouped One', { exact: true })).toBeVisible();
    await expect(dashboard.getByText('E2E Grouped Two', { exact: true })).toBeVisible();
  });

  test('09 Collapse All hides tabs inside groups', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Collapse One');
    await createTabPage(context, 'E2E Collapse Two');
    const tabIds = await serviceWorker.evaluate(async () => {
      const tabs = await chrome.tabs.query({});
      return tabs.filter((tab) => tab.title?.startsWith('E2E Collapse')).map((tab) => tab.id as number);
    });
    const groupId = await serviceWorker.evaluate(async (ids) => chrome.tabs.group({ tabIds: ids as [number, ...number[]] }), tabIds);
    await serviceWorker.evaluate(async (gid) => chrome.tabGroups.update(gid as number, { title: 'E2E Collapse Island', color: 'blue' }), groupId);
    await waitForTitle(dashboard, 'E2E Collapse Island');

    await dashboard.getByTitle('Collapse All').click();
    await expect(dashboard.getByText('E2E Collapse One', { exact: true })).toHaveCount(0, { timeout: 10_000 });
  });

  test('10 Expand All shows tabs inside collapsed groups', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Expand One');
    await createTabPage(context, 'E2E Expand Two');
    const tabIds = await serviceWorker.evaluate(async () => {
      const tabs = await chrome.tabs.query({});
      return tabs.filter((tab) => tab.title?.startsWith('E2E Expand')).map((tab) => tab.id as number);
    });
    const groupId = await serviceWorker.evaluate(async (ids) => chrome.tabs.group({ tabIds: ids as [number, ...number[]] }), tabIds);
    await serviceWorker.evaluate(async (gid) => {
      await chrome.tabGroups.update(gid as number, { title: 'E2E Expand Island', color: 'blue' });
      await chrome.tabGroups.update(gid as number, { collapsed: true });
    }, groupId);
    await waitForTitle(dashboard, 'E2E Expand Island');

    await dashboard.getByTitle('Expand All').click();
    await waitForTitle(dashboard, 'E2E Expand One');
  });

  test('11 context menu FREEZE discards the real tab', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Freeze Tab');
    await waitForTitle(dashboard, 'E2E Freeze Tab');
    await createTabPage(context, 'E2E Freeze Active Sink');
    await waitForTitle(dashboard, 'E2E Freeze Active Sink');
    const targetTab = await waitForTab(serviceWorker, (item) => item.title === 'E2E Freeze Tab');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((item) => item.id === targetTab.id)?.active;
    }).toBe(false);

    await rightClickCardAction(dashboard, 'E2E Freeze Tab', 'FREEZE');

    const tab = await waitForTab(serviceWorker, (item) => item.title === 'E2E Freeze Tab');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((item) => item.id === tab.id)?.discarded;
    }).toBe(true);
  });

  test('12 context menu PIN pins the real tab', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Pin Tab');
    await waitForTitle(dashboard, 'E2E Pin Tab');

    await rightClickCardAction(dashboard, 'E2E Pin Tab', 'PIN');

    const tab = await waitForTab(serviceWorker, (item) => item.title === 'E2E Pin Tab');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((item) => item.id === tab.id)?.pinned;
    }).toBe(true);
  });

  test('13 context menu MUTE mutes the real tab', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Mute Tab');
    await waitForTitle(dashboard, 'E2E Mute Tab');

    await rightClickCardAction(dashboard, 'E2E Mute Tab', 'MUTE');

    const tab = await waitForTab(serviceWorker, (item) => item.title === 'E2E Mute Tab');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((item) => item.id === tab.id)?.mutedInfo?.muted;
    }).toBe(true);
  });

  test('14 context menu DUPLICATE duplicates the real tab', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Duplicate Tab');
    await waitForTitle(dashboard, 'E2E Duplicate Tab');

    await rightClickCardAction(dashboard, 'E2E Duplicate Tab', 'DUPLICATE');

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.filter((item) => item.title === 'E2E Duplicate Tab').length;
    }).toBe(2);
  });

  test('15 close tab button closes the real Chrome tab', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Close Button Tab');
    await waitForTitle(dashboard, 'E2E Close Button Tab');
    const tab = await waitForTab(serviceWorker, (item) => item.title === 'E2E Close Button Tab');

    const card = cardForTitle(dashboard, 'E2E Close Button Tab');
    await card.hover();
    await card.getByTitle('Close Tab').click();

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((item) => item.id === tab.id);
    }).toBe(false);
  });

  test('16 Group ungrouped groups loose real tabs', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Loose One');
    await createTabPage(context, 'E2E Loose Two');
    await waitForTitle(dashboard, 'E2E Loose One');
    await waitForTitle(dashboard, 'E2E Loose Two');
    const tabIds = await serviceWorker.evaluate(async () => {
      const tabs = await chrome.tabs.query({});
      return tabs.filter((tab) => tab.title?.startsWith('E2E Loose')).map((tab) => tab.id as number);
    });
    expect(tabIds).toHaveLength(2);

    await dashboard.getByTitle(/Group 2 ungrouped tabs/).click();

    await expect.poll(async () => {
      const tabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
      const matched = tabs.filter((tab) => tabIds.includes(tab.id as number));
      return matched.length === 2
        && matched.every((tab) => tab.groupId >= 0)
        && matched[0].groupId === matched[1].groupId;
    }).toBe(true);
  });
});
