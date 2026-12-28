import { test, expect } from './fixtures/extension';
import { createTabPage, getChromeTabs, routeHtmlPage, waitForTab, waitForTitle } from './helpers';

async function executeSearch(dashboard: import('@playwright/test').Page, query: string): Promise<void> {
  await dashboard.getByPlaceholder('Search tabs...').fill(query);
  await expect.poll(async () => {
    const title = await dashboard.getByTitle(/Execute on \d+ tabs/).getAttribute('title');
    const match = title?.match(/^Execute on (\d+) tabs$/);
    return match ? Number(match[1]) : 0;
  }).toBeGreaterThan(0);
  await dashboard.getByTitle(/Execute on \d+ tabs/).click();
}

test.describe('Search and commands', () => {
  test('17 searches by title and enters Search Mode', async ({ context, dashboard }) => {
    await createTabPage(context, 'E2E Search Target');
    await waitForTitle(dashboard, 'E2E Search Target');

    await dashboard.getByPlaceholder('Search tabs...').fill('E2E Search Target');
    await expect(dashboard.getByText('Search Mode')).toBeVisible();
    await expect(dashboard.getByText('E2E Search Target', { exact: true }).first()).toBeVisible();
  });

  test('18 Escape clears search and exits Search Mode', async ({ context, dashboard }) => {
    await createTabPage(context, 'E2E Escape Target');
    await waitForTitle(dashboard, 'E2E Escape Target');
    const input = dashboard.getByPlaceholder('Search tabs...');
    await input.fill('E2E Escape');
    await expect(dashboard.getByText('Search Mode')).toBeVisible();

    await input.press('Escape');
    await expect(input).toHaveValue('');
    await expect(dashboard.getByText('Search Mode')).toHaveCount(0);
  });

  test('19 searches by URL fragment', async ({ context, dashboard }) => {
    const pageUrl = 'https://e2e-tab.test/url-fragment-marker.html';
    await routeHtmlPage(context, pageUrl, 'URL Search Page', 'URL fragment page');
    const page = await context.newPage();
    await page.goto(pageUrl);
    await waitForTitle(dashboard, 'URL Search Page');

    await dashboard.getByPlaceholder('Search tabs...').fill('url-fragment-marker');
    await expect(dashboard.getByText('Search Mode')).toBeVisible();
    await expect(dashboard.getByText('URL Search Page', { exact: true }).first()).toBeVisible();
  });

  test('20 no-results query shows the empty state', async ({ dashboard }) => {
    await dashboard.getByPlaceholder('Search tabs...').fill('definitely-no-match-xyz');
    await expect(dashboard.getByText('No tabs found')).toBeVisible();
  });

  test('21 !pinned filter finds a pinned tab', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Pinned Filter');
    await waitForTitle(dashboard, 'E2E Pinned Filter');
    const tab = await waitForTab(serviceWorker, (item) => item.title === 'E2E Pinned Filter');
    await serviceWorker.evaluate(async (id) => chrome.tabs.update(id as number, { pinned: true }), tab.id);

    await dashboard.getByPlaceholder('Search tabs...').fill('!pinned E2E Pinned Filter');
    await expect(dashboard.getByText('Search Mode')).toBeVisible();
    await expect(dashboard.getByText('E2E Pinned Filter', { exact: true }).first()).toBeVisible();
  });

  test('22 /delete command deletes a real tab', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Delete Command');
    await waitForTitle(dashboard, 'E2E Delete Command');
    const tab = await waitForTab(serviceWorker, (item) => item.title === 'E2E Delete Command');
    await dashboard.bringToFront();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((item) => item.id === tab.id)?.active;
    }).toBe(false);

    await executeSearch(dashboard, '/delete E2E Delete Command');

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((item) => item.id === tab.id);
    }).toBe(false);
  });

  test('23 /freeze command freezes a real tab', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Freeze Command');
    await waitForTitle(dashboard, 'E2E Freeze Command');
    await createTabPage(context, 'E2E Freeze Active Sink');
    await waitForTitle(dashboard, 'E2E Freeze Active Sink');
    const tab = await waitForTab(serviceWorker, (item) => item.title === 'E2E Freeze Command');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((item) => item.id === tab.id)?.active;
    }).toBe(false);

    await executeSearch(dashboard, '/freeze E2E Freeze Command');

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((item) => item.title === 'E2E Freeze Command')?.discarded;
    }).toBe(true);
  });

  test('24 /save command saves a real tab to the vault', async ({ context, dashboard }) => {
    await createTabPage(context, 'E2E Save Command');
    await waitForTitle(dashboard, 'E2E Save Command');

    await executeSearch(dashboard, '/save E2E Save Command');

    await expect(dashboard.getByText('E2E Save Command', { exact: true })).toHaveCount(2, { timeout: 10_000 });
  });

  test('25 Group search results groups matching real tabs', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Group Search One');
    await createTabPage(context, 'E2E Group Search Two');
    await waitForTitle(dashboard, 'E2E Group Search One');
    await waitForTitle(dashboard, 'E2E Group Search Two');
    const tabIds = await serviceWorker.evaluate(async () => {
      const tabs = await chrome.tabs.query({});
      return tabs.filter((tab) => tab.title?.startsWith('E2E Group Search')).map((tab) => tab.id as number);
    });
    expect(tabIds).toHaveLength(2);

    await dashboard.getByPlaceholder('Search tabs...').fill('E2E Group Search');
    await dashboard.getByTitle('Group search results').click();

    await expect.poll(async () => {
      const tabs = await serviceWorker.evaluate(async () => chrome.tabs.query({}));
      const matched = tabs.filter((tab) => tabIds.includes(tab.id as number));
      return matched.length === 2
        && matched.every((tab) => tab.groupId >= 0)
        && matched[0].groupId === matched[1].groupId;
    }).toBe(true);
  });
});
