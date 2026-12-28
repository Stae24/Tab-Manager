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

  test('66 applies tabGap to vertical spacing between top-level rows and not inner card gap', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Gap Tab One');
    await createTabPage(context, 'E2E Gap Tab Two');
    await createTabPage(context, 'E2E Gap Group Tab');
    await waitForTitle(dashboard, 'E2E Gap Tab One');
    await waitForTitle(dashboard, 'E2E Gap Tab Two');
    await waitForTitle(dashboard, 'E2E Gap Group Tab');

    const groupTab = await chromeTabByTitle(serviceWorker, 'E2E Gap Group Tab');
    if (groupTab.id === undefined) throw new Error('Missing group tab id');
    await groupRealTabs(serviceWorker, [groupTab.id], 'E2E Gap Group');
    await waitForTitle(dashboard, 'E2E Gap Group');

    const setTabGap = async (value: number) => {
      await serviceWorker.evaluate(async (gap) => {
        const current = await chrome.storage.sync.get(['appearanceSettings']);
        await chrome.storage.sync.set({
          appearanceSettings: {
            ...(current.appearanceSettings ?? {}),
            tabGap: gap,
          },
        });
      }, value);
      await dashboard.reload();
      await waitForTitle(dashboard, 'E2E Gap Tab One');
      await waitForTitle(dashboard, 'E2E Gap Tab Two');
      await waitForTitle(dashboard, 'E2E Gap Group');
    };

    const measure = async () => {
      const card1 = cardForTitle(dashboard, 'E2E Gap Tab One');
      const card2 = cardForTitle(dashboard, 'E2E Gap Tab Two');
      const group = groupHeaderForTitle(dashboard, 'E2E Gap Group');
      const box1 = await card1.boundingBox();
      const box2 = await card2.boundingBox();
      const groupBox = await group.boundingBox();
      if (!box1 || !box2 || !groupBox) throw new Error('Missing row bounding boxes');

      const innerGap = await card1.evaluate((el) => getComputedStyle(el).gap);
      const tabToTabGap = box2.y - (box1.y + box1.height);
      const tabToGroupGap = groupBox.y - (box2.y + box2.height);
      return { innerGap, tabToTabGap, tabToGroupGap };
    };

    await setTabGap(0);
    const zero = await measure();

    await setTabGap(20);
    const twenty = await measure();

    expect(twenty.innerGap).toBe(zero.innerGap);
    expect(twenty.innerGap).not.toBe('20px');
    expect(twenty.tabToTabGap - zero.tabToTabGap).toBeGreaterThanOrEqual(18);
    expect(twenty.tabToGroupGap - zero.tabToGroupGap).toBeGreaterThanOrEqual(18);
  });

  test('67 does not oscillate when dragging a tab onto a group boundary with custom tabGap', async ({ context, serviceWorker, dashboard }) => {
    await serviceWorker.evaluate(async () => {
      const current = await chrome.storage.sync.get(['appearanceSettings']);
      await chrome.storage.sync.set({
        appearanceSettings: {
          ...(current.appearanceSettings ?? {}),
          tabGap: 20,
        },
      });
    });
    await dashboard.reload();

    await createTabPage(context, 'E2E Stable Drag');
    await createTabPage(context, 'E2E Stable Group Tab');
    await waitForTitle(dashboard, 'E2E Stable Drag');
    await waitForTitle(dashboard, 'E2E Stable Group Tab');

    const groupTab = await chromeTabByTitle(serviceWorker, 'E2E Stable Group Tab');
    if (groupTab.id === undefined) throw new Error('Missing group tab id');
    await groupRealTabs(serviceWorker, [groupTab.id], 'E2E Stable Group');
    await waitForTitle(dashboard, 'E2E Stable Group');

    const source = cardForTitle(dashboard, 'E2E Stable Drag');
    const targetHeader = groupHeaderForTitle(dashboard, 'E2E Stable Group');
    const from = await source.boundingBox();
    const to = await targetHeader.boundingBox();
    if (!from || !to) throw new Error('Missing drag bounding boxes');

    const startX = from.x + from.width / 2;
    const startY = from.y + from.height / 2;
    const toX = to.x + to.width / 2;
    const toY = to.y + to.height / 2;

    // Sample how many times the dragged card toggles between being inside vs outside the group DOM container
    await dashboard.evaluate(() => {
      const samples: boolean[] = [];
      (window as unknown as Record<string, unknown>).__dragSamples = samples;
      (window as unknown as Record<string, unknown>).__stopSampling = false;
      const sample = () => {
        if ((window as unknown as Record<string, unknown>).__stopSampling) return;
        const cardSpan = Array.from(document.querySelectorAll('span')).find(
          (el) => el.textContent === 'E2E Stable Drag'
        );
        const groupHeaderSpan = Array.from(document.querySelectorAll('span[title="Double-click to rename"]')).find(
          (el) => el.textContent === 'E2E Stable Group'
        );
        const groupRoot = groupHeaderSpan?.closest('div[data-index]');
        const isInsideGroup = Boolean(cardSpan && groupRoot && groupRoot.contains(cardSpan));
        samples.push(isInsideGroup);
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });

    await dashboard.mouse.move(startX, startY);
    await dashboard.mouse.down();
    await dashboard.mouse.move(startX, startY + 12, { steps: 4 });
    await dashboard.mouse.move(toX, toY, { steps: 12 });
    await dashboard.waitForTimeout(350);

    const flips = await dashboard.evaluate(() => {
      (window as unknown as Record<string, unknown>).__stopSampling = true;
      const samples = ((window as unknown as Record<string, unknown>).__dragSamples as boolean[]) ?? [];
      let count = 0;
      for (let i = 1; i < samples.length; i += 1) {
        if (samples[i] !== samples[i - 1]) count += 1;
      }
      return count;
    });

    await dashboard.mouse.up();
    // At most one transition into the group (no ping-ponging back and forth)
    expect(flips).toBeLessThanOrEqual(1);
  });

  test('68 drags a tab from Group A into the proximity gap between Group A and Group B without hijacking drops into Group B', async ({ context, serviceWorker, dashboard }) => {
    await serviceWorker.evaluate(async () => {
      const current = await chrome.storage.sync.get(['appearanceSettings']);
      await chrome.storage.sync.set({
        appearanceSettings: {
          ...(current.appearanceSettings ?? {}),
          tabGap: 20,
        },
      });
    });
    await dashboard.reload();

    await createTabPage(context, 'E2E Gap Src 1');
    await createTabPage(context, 'E2E Gap Src 2');
    await createTabPage(context, 'E2E Gap Dst 1');
    await waitForTitle(dashboard, 'E2E Gap Src 1');
    await waitForTitle(dashboard, 'E2E Gap Src 2');
    await waitForTitle(dashboard, 'E2E Gap Dst 1');

    const src1 = await chromeTabByTitle(serviceWorker, 'E2E Gap Src 1');
    const src2 = await chromeTabByTitle(serviceWorker, 'E2E Gap Src 2');
    const dst1 = await chromeTabByTitle(serviceWorker, 'E2E Gap Dst 1');
    if (src1.id === undefined || src2.id === undefined || dst1.id === undefined) {
      throw new Error('Missing tab ids');
    }

    const groupAId = await groupRealTabs(serviceWorker, [src1.id, src2.id], 'E2E Gap Group A');
    const groupBId = await groupRealTabs(serviceWorker, [dst1.id], 'E2E Gap Group B');
    await waitForTitle(dashboard, 'E2E Gap Group A');
    await waitForTitle(dashboard, 'E2E Gap Group B');

    // 1) Drag Src 1 onto Dst 1 (first tab inside Group B) — must land inside Group B, not get hijacked by gap
    await dragTo(
      dashboard,
      cardForTitle(dashboard, 'E2E Gap Src 1'),
      cardForTitle(dashboard, 'E2E Gap Dst 1')
    );

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === src1.id)?.groupId;
    }, { timeout: 10_000 }).toBe(groupBId);

    // Wait for the dashboard DOM to reflect the completed move into Group B before measuring seam coordinates
    await expect(
      groupHeaderForTitle(dashboard, 'E2E Gap Group B')
        .locator('xpath=ancestor::div[@data-index][1]')
        .getByText('E2E Gap Src 1', { exact: true })
    ).toBeVisible({ timeout: 10_000 });
    await dashboard.waitForTimeout(100);

    // 2) Drag Src 2 into the seam between Group A and Group B — should become ungrouped between them
    //    AND total list height must never spike by an extra tab height (no double-space / "2 places at once").
    const src2Card = cardForTitle(dashboard, 'E2E Gap Src 2');
    const groupBHeader = groupHeaderForTitle(dashboard, 'E2E Gap Group B');
    const src2Box = await src2Card.boundingBox();
    const groupBBox = await groupBHeader.boundingBox();
    if (!src2Box || !groupBBox) throw new Error('Missing bounding boxes for gap drag');

    const baselineListHeight = await dashboard.evaluate(() => {
      const list = document.querySelector('#live-dropzone div.relative.shrink-0') as HTMLElement | null;
      return list ? list.getBoundingClientRect().height : 0;
    });

    await dashboard.evaluate(() => {
      (window as unknown as Record<string, unknown>).__maxListHeight = 0;
      (window as unknown as Record<string, unknown>).__stopHeightSample = false;
      const sample = () => {
        if ((window as unknown as Record<string, unknown>).__stopHeightSample) return;
        const list = document.querySelector('#live-dropzone div.relative.shrink-0') as HTMLElement | null;
        if (list) {
          const h = list.getBoundingClientRect().height;
          const prev = (window as unknown as Record<string, unknown>).__maxListHeight as number;
          if (h > prev) (window as unknown as Record<string, unknown>).__maxListHeight = h;
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });

    const seamX = groupBBox.x + groupBBox.width / 2;
    const seamY = groupBBox.y - 10; // middle of the 20px tabGap seam above Group B

    await dashboard.mouse.move(src2Box.x + src2Box.width / 2, src2Box.y + src2Box.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(src2Box.x + src2Box.width / 2, src2Box.y + src2Box.height / 2 + 12, { steps: 4 });
    await dashboard.mouse.move(seamX, seamY, { steps: 14 });
    await dashboard.waitForTimeout(250);
    await dashboard.mouse.up();

    const maxListHeight = await dashboard.evaluate(() => {
      (window as unknown as Record<string, unknown>).__stopHeightSample = true;
      return (window as unknown as Record<string, unknown>).__maxListHeight as number;
    });

    // Only the difference between tabGap (20px) and groupTabGap (4px) = 16px is allowed;
    // an extra tab height (+40px or more) means the gap pushed items down while the tab was still in Group A.
    expect(maxListHeight - baselineListHeight).toBeLessThanOrEqual(20);

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === src2.id)?.groupId;
    }, { timeout: 10_000 }).toBe(-1);

    const finalTabs = await getChromeTabs(serviceWorker);
    expect(finalTabs.find((tab) => tab.id === src1.id)?.groupId).toBe(groupBId);
    expect(finalTabs.find((tab) => tab.id === src2.id)?.groupId).toBe(-1);
    expect(finalTabs.find((tab) => tab.id === dst1.id)?.groupId).toBe(groupBId);
    expect(groupAId).not.toBe(groupBId);
  });
});
