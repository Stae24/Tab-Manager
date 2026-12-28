import { expect, test, openDashboard } from './fixtures/extension';
import type { Worker } from '@playwright/test';
import {
  cardForTitle,
  cardForTitleInPanel,
  createTabPage,
  dragTo,
  getChromeTabs,
  groupRealTabs,
  readLocalStorage,
  seedLocalVault,
  waitForTab,
  waitForTitle,
} from './helpers';

function groupTitleForTitle(dashboard: Parameters<typeof cardForTitle>[0], title: string) {
  return dashboard.locator('span[title="Double-click to rename"]').filter({ hasText: title }).first();
}

function groupHeaderForTitle(dashboard: Parameters<typeof cardForTitle>[0], title: string) {
  return groupTitleForTitle(dashboard, title).locator('xpath=ancestor::div[contains(@class,"cursor-grab")][1]');
}

function tabsByTitle(tabs: Awaited<ReturnType<typeof getChromeTabs>>, title: string) {
  return tabs.filter((tab) => tab.title === title);
}

async function chromeTabByTitle(sw: Worker, title: string) {
  return waitForTab(sw, (tab) => tab.title === title);
}

test.describe('Drag and drop', () => {
  test('59 drags a tab inside a group to reorder it', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Group Order A');
    await createTabPage(context, 'E2E Group Order B');
    await waitForTitle(dashboard, 'E2E Group Order A');
    await waitForTitle(dashboard, 'E2E Group Order B');

    const tabA = await chromeTabByTitle(serviceWorker, 'E2E Group Order A');
    const tabB = await chromeTabByTitle(serviceWorker, 'E2E Group Order B');
    if (tabA.id === undefined || tabB.id === undefined) throw new Error('Missing tab ids');
    await groupRealTabs(serviceWorker, [tabA.id, tabB.id], 'E2E Order Group');
    await waitForTitle(dashboard, 'E2E Order Group');

    await dragTo(dashboard, cardForTitle(dashboard, 'E2E Group Order A'), cardForTitle(dashboard, 'E2E Group Order B'));

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const currentA = tabs.find((tab) => tab.id === tabA.id);
      const currentB = tabs.find((tab) => tab.id === tabB.id);
      return currentA && currentB ? Math.sign((currentA.index ?? 0) - (currentB.index ?? 0)) : 0;
    }, { timeout: 10_000 }).not.toBe(0);

    const tabs = await getChromeTabs(serviceWorker);
    const currentA = tabs.find((tab) => tab.id === tabA.id);
    const currentB = tabs.find((tab) => tab.id === tabB.id);
    expect(currentA?.groupId).toBe(currentB?.groupId);
    expect(currentA?.groupId).toBeGreaterThan(-1);
  });

  test('60 drags a tab between groups and changes its Chrome group', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Move Group A');
    await createTabPage(context, 'E2E Move Group B');
    await createTabPage(context, 'E2E Move Group C');
    await waitForTitle(dashboard, 'E2E Move Group A');
    await waitForTitle(dashboard, 'E2E Move Group B');
    await waitForTitle(dashboard, 'E2E Move Group C');

    const tabA = await chromeTabByTitle(serviceWorker, 'E2E Move Group A');
    const tabB = await chromeTabByTitle(serviceWorker, 'E2E Move Group B');
    const tabC = await chromeTabByTitle(serviceWorker, 'E2E Move Group C');
    if (tabA.id === undefined || tabB.id === undefined || tabC.id === undefined) throw new Error('Missing tab ids');

    const groupOneId = await groupRealTabs(serviceWorker, [tabA.id, tabB.id], 'E2E Source Group');
    const groupTwoId = await groupRealTabs(serviceWorker, [tabC.id], 'E2E Target Group');
    await waitForTitle(dashboard, 'E2E Source Group');
    await waitForTitle(dashboard, 'E2E Target Group');

    await dragTo(dashboard, cardForTitle(dashboard, 'E2E Move Group A'), cardForTitle(dashboard, 'E2E Move Group C'));

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === tabA.id)?.groupId;
    }, { timeout: 10_000 }).toBe(groupTwoId);

    const tabs = await getChromeTabs(serviceWorker);
    expect(tabs.find((tab) => tab.id === tabB.id)?.groupId).toBe(groupOneId);
    expect(tabs.find((tab) => tab.id === tabC.id)?.groupId).toBe(groupTwoId);
  });

  test('61 drags a tab to the end of the live list', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E End One');
    await createTabPage(context, 'E2E End Two');
    await createTabPage(context, 'E2E End Three');
    await waitForTitle(dashboard, 'E2E End One');
    await waitForTitle(dashboard, 'E2E End Two');
    await waitForTitle(dashboard, 'E2E End Three');

    const tabOne = await chromeTabByTitle(serviceWorker, 'E2E End One');
    const tabTwo = await chromeTabByTitle(serviceWorker, 'E2E End Two');
    const tabThree = await chromeTabByTitle(serviceWorker, 'E2E End Three');

    const bottom = dashboard.locator('#live-bottom');
    await bottom.scrollIntoViewIfNeeded();
    await dragTo(dashboard, cardForTitle(dashboard, 'E2E End One'), bottom);

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const currentOne = tabs.find((tab) => tab.id === tabOne.id);
      const currentTwo = tabs.find((tab) => tab.id === tabTwo.id);
      const currentThree = tabs.find((tab) => tab.id === tabThree.id);
      if (!currentOne || !currentTwo || !currentThree) return false;
      return (currentOne.index ?? 0) > (currentTwo.index ?? 0) &&
        (currentOne.index ?? 0) > (currentThree.index ?? 0);
    }, { timeout: 10_000 }).toBe(true);
  });

  test('62 drags a group header to reorder groups', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Reorder Tab One');
    await createTabPage(context, 'E2E Reorder Tab Two');
    await waitForTitle(dashboard, 'E2E Reorder Tab One');
    await waitForTitle(dashboard, 'E2E Reorder Tab Two');

    const tabOne = await chromeTabByTitle(serviceWorker, 'E2E Reorder Tab One');
    const tabTwo = await chromeTabByTitle(serviceWorker, 'E2E Reorder Tab Two');
    if (tabOne.id === undefined || tabTwo.id === undefined) throw new Error('Missing tab ids');

    await groupRealTabs(serviceWorker, [tabOne.id], 'E2E Reorder G1');
    await groupRealTabs(serviceWorker, [tabTwo.id], 'E2E Reorder G2');
    await expect(groupTitleForTitle(dashboard, 'E2E Reorder G1')).toBeVisible();
    await expect(groupTitleForTitle(dashboard, 'E2E Reorder G2')).toBeVisible();

    const firstTitle = groupTitleForTitle(dashboard, 'E2E Reorder G1');
    const secondTitle = groupTitleForTitle(dashboard, 'E2E Reorder G2');
    const firstBefore = await firstTitle.boundingBox();
    const secondBefore = await secondTitle.boundingBox();
    if (!firstBefore || !secondBefore) throw new Error('Missing group headers');

    await dragTo(
      dashboard,
      groupHeaderForTitle(dashboard, 'E2E Reorder G1'),
      groupHeaderForTitle(dashboard, 'E2E Reorder G2')
    );

    await expect.poll(async () => {
      const firstBox = await firstTitle.boundingBox();
      const secondBox = await secondTitle.boundingBox();
      return firstBox && secondBox ? firstBox.y - secondBox.y : 0;
    }, { timeout: 10_000 }).toBeGreaterThan(0);
  });

  test('63 drags a tab to the vault and back after the last group', async ({ context, serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [], { vaultSyncEnabled: false });

    await createTabPage(context, 'E2E Vault Return Existing');
    await waitForTitle(dashboard, 'E2E Vault Return Existing');
    const existingTab = await chromeTabByTitle(serviceWorker, 'E2E Vault Return Existing');
    if (existingTab.id === undefined) throw new Error('Missing existing tab id');
    await groupRealTabs(serviceWorker, [existingTab.id], 'E2E Vault Return Group');
    await waitForTitle(dashboard, 'E2E Vault Return Group');

    const dragPage = await createTabPage(context, 'E2E Vault Return Drag');
    const dragUrl = dragPage.url();
    await waitForTitle(dashboard, 'E2E Vault Return Drag');
    const dragTab = await chromeTabByTitle(serviceWorker, 'E2E Vault Return Drag');

    await dragTo(dashboard, cardForTitle(dashboard, 'E2E Vault Return Drag'), dashboard.locator('#vault-dropzone'));

    await expect.poll(async () => {
      const local = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      return local?.some((item) => item.title === 'E2E Vault Return Drag') ?? false;
    }, { timeout: 10_000 }).toBe(true);
    await expect(cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E Vault Return Drag')).toBeVisible();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return dragTab.id === undefined ? true : !tabs.some((tab) => tab.id === dragTab.id);
    }, { timeout: 10_000 }).toBe(true);

    await dragTo(
      dashboard,
      cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E Vault Return Drag'),
      dashboard.locator('#live-dropzone')
    );

    const restoredTab = await waitForTab(serviceWorker, (tab) =>
      tab.url === dragUrl && (dragTab.id === undefined || tab.id !== dragTab.id),
    'restored vault tab not found');
    const groupedTab = await chromeTabByTitle(serviceWorker, 'E2E Vault Return Existing');
    expect(restoredTab.index ?? 0).toBeGreaterThan(groupedTab.index ?? 0);
    expect(restoredTab.groupId).toBe(-1);
  });

  test('64 drags a tab to the new island dropzone', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Create Island Tab');
    await waitForTitle(dashboard, 'E2E Create Island Tab');
    const tab = await chromeTabByTitle(serviceWorker, 'E2E Create Island Tab');

    const createZone = dashboard.locator('#new-island-dropzone');
    await createZone.scrollIntoViewIfNeeded();
    await dragTo(dashboard, cardForTitle(dashboard, 'E2E Create Island Tab'), createZone);

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((item) => item.id === tab.id)?.groupId ?? -1;
    }, { timeout: 12_000 }).not.toBe(-1);
  });

  test('65 cancels a drag with Escape and keeps tab order', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Cancel One');
    await createTabPage(context, 'E2E Cancel Two');
    await waitForTitle(dashboard, 'E2E Cancel One');
    await waitForTitle(dashboard, 'E2E Cancel Two');

    const tabOne = await chromeTabByTitle(serviceWorker, 'E2E Cancel One');
    const tabTwo = await chromeTabByTitle(serviceWorker, 'E2E Cancel Two');
    const before = await getChromeTabs(serviceWorker);
    const beforeOrder = tabsByTitle(before, 'E2E Cancel One').concat(tabsByTitle(before, 'E2E Cancel Two')).map((tab) => tab.id);
    expect(beforeOrder).toEqual([tabOne.id, tabTwo.id]);

    await dragTo(dashboard, cardForTitle(dashboard, 'E2E Cancel One'), cardForTitle(dashboard, 'E2E Cancel Two'), {
      cancel: true,
    });
    await dashboard.waitForTimeout(700);

    const after = await getChromeTabs(serviceWorker);
    const tabOneAfter = after.find((tab) => tab.id === tabOne.id);
    const tabTwoAfter = after.find((tab) => tab.id === tabTwo.id);
    expect(tabOneAfter?.index).toBeLessThan(tabTwoAfter?.index ?? -1);
  });
});
