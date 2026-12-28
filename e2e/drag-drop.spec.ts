import { expect, test, openDashboard } from './fixtures/extension';
import type { BrowserContext, Locator, Page, Worker } from '@playwright/test';
import {
  cardForTitle,
  cardForTitleInPanel,
  createTabPage,
  dragTo,
  getChromeTabs,
  groupRealTabs,
  makeVaultGroup,
  makeVaultTab,
  readLocalStorage,
  seedLocalVault,
  waitForTab,
  waitForTitle,
} from './helpers';

const DEFAULT_GROUP_TAB_GAP = 4;
const TAB_GAP_MATRIX = [0, 8, 16] as const;

type AppearancePatch = Record<string, unknown>;

async function setAppearanceSettings(sw: Worker, patch: AppearancePatch): Promise<void> {
  await sw.evaluate(async (settingsPatch) => {
    const current = await chrome.storage.sync.get(['appearanceSettings']);
    await chrome.storage.sync.set({
      appearanceSettings: { ...(current.appearanceSettings ?? {}), ...settingsPatch },
    });
  }, patch);
}

async function applySettingsAndReload(dashboard: Page, sw: Worker, patch: AppearancePatch): Promise<void> {
  await setAppearanceSettings(sw, patch);
  await dashboard.reload();
  await dashboard.waitForLoadState('domcontentloaded');
}

async function waitForStableBox(locator: Locator) {
  let previous = await locator.boundingBox();
  if (!previous) throw new Error('Element is not visible');
  for (let i = 0; i < 25; i += 1) {
    await locator.page().waitForTimeout(60);
    const next = await locator.boundingBox();
    if (!next) throw new Error('Element disappeared');
    if (
      Math.abs(next.x - previous.x) < 0.5 &&
      Math.abs(next.y - previous.y) < 0.5 &&
      Math.abs(next.width - previous.width) < 0.5 &&
      Math.abs(next.height - previous.height) < 0.5
    ) {
      return next;
    }
    previous = next;
  }
  return previous;
}

async function sampleSeamDrag(options: {
  dashboard: Page;
  source: Locator;
  groupBHeader: Locator;
  listSelector: string;
  panelPrefix: string;
  tabGap: number;
  holdMs?: number;
}) {
  const { dashboard, source, groupBHeader, listSelector, panelPrefix, tabGap, holdMs = 250 } = options;
  const [srcBox, groupBBox] = await Promise.all([
    waitForStableBox(source),
    waitForStableBox(groupBHeader),
  ]);

  const baselineListHeight = await dashboard.evaluate((selector) => {
    const list = document.querySelector(selector) as HTMLElement | null;
    return list ? list.getBoundingClientRect().height : 0;
  }, listSelector);

  await dashboard.evaluate(({ selector, panel }) => {
    const w = window as unknown as Record<string, unknown>;
    w.__maxListHeight = 0;
    w.__stopHeightSample = false;
    w.__gapIndicatorSamples = [];
    const sample = () => {
      if (w.__stopHeightSample) return;
      const list = document.querySelector(selector) as HTMLElement | null;
      if (list) {
        const h = list.getBoundingClientRect().height;
        const prev = w.__maxListHeight as number;
        if (h > prev) w.__maxListHeight = h;
      }
      const gapEl = document.querySelector(`${panel} [data-gap-expanded="true"]`);
      if (gapEl) {
        const overlay = gapEl.firstElementChild as HTMLElement | null;
        const bar = overlay?.children[1] as HTMLElement | null;
        const rect = (bar ?? overlay)?.getBoundingClientRect();
        if (rect) {
          (w.__gapIndicatorSamples as Array<{ centerY: number; viewportHeight: number }>).push({
            centerY: rect.top + rect.height / 2,
            viewportHeight: window.innerHeight,
          });
        }
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, { selector: listSelector, panel: panelPrefix });

  const seamX = groupBBox.x + groupBBox.width / 2;
  const seamY = groupBBox.y - Math.max(tabGap / 2, 1);

  await dashboard.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2);
  await dashboard.mouse.down();
  await dashboard.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2 + 12, { steps: 4 });
  await dashboard.mouse.move(seamX, seamY, { steps: 14 });
  await dashboard.waitForTimeout(holdMs);
  await dashboard.mouse.up();

  const samples = await dashboard.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__stopHeightSample = true;
    return {
      maxListHeight: w.__maxListHeight as number,
      indicatorSamples: (w.__gapIndicatorSamples as Array<{ centerY: number; viewportHeight: number }>) ?? [],
    };
  });

  return {
    baselineListHeight,
    maxListHeight: samples.maxListHeight,
    indicatorSamples: samples.indicatorSamples,
    groupBBox,
  };
}

interface GroupBorderStats {
  minListHeight: number;
  maxListHeight: number;
  maxOverlap: number;
  maxRowGap: number;
  maxTrailingBlank: number;
  minGapAfterGroup: number;
  maxGapAfterGroup: number;
  stateTransitions: number;
  states: string[];
  frames: number;
}

async function getListHeight(dashboard: Page, listSelector: string): Promise<number> {
  return dashboard.evaluate((selector) => {
    const list = document.querySelector(selector) as HTMLElement | null;
    return list ? list.getBoundingClientRect().height : 0;
  }, listSelector);
}

async function startGroupBorderSampler(
  dashboard: Page,
  options: { listSelector: string; sourceTitle: string; groupTitle: string }
): Promise<void> {
  await dashboard.evaluate(({ listSelector, sourceTitle, groupTitle }) => {
    const w = window as unknown as Record<string, unknown>;
    w.__groupBorderStats = {
      minListHeight: Infinity,
      maxListHeight: 0,
      maxOverlap: 0,
      maxRowGap: 0,
      maxTrailingBlank: 0,
      minGapAfterGroup: Infinity,
      maxGapAfterGroup: -Infinity,
      stateTransitions: 0,
      currentState: '',
      states: [] as string[],
      frames: 0,
    };
    w.__stopGroupBorderSampler = false;

    const sample = () => {
      if (w.__stopGroupBorderSampler) return;
      const list = document.querySelector(listSelector) as HTMLElement | null;
      if (!list) {
        requestAnimationFrame(sample);
        return;
      }
      const stats = w.__groupBorderStats as {
        minListHeight: number;
        maxListHeight: number;
        maxOverlap: number;
        maxRowGap: number;
        maxTrailingBlank: number;
        minGapAfterGroup: number;
        maxGapAfterGroup: number;
        stateTransitions: number;
        currentState: string;
        states: string[];
        frames: number;
      };
      const listRect = list.getBoundingClientRect();
      const children = Array.from(list.children) as HTMLElement[];
      const rects = children.map((child) => child.getBoundingClientRect());

      stats.frames += 1;
      stats.minListHeight = Math.min(stats.minListHeight, listRect.height);
      stats.maxListHeight = Math.max(stats.maxListHeight, listRect.height);
      for (let i = 1; i < rects.length; i += 1) {
        const overlap = rects[i - 1].bottom - rects[i].top;
        const rowGap = rects[i].top - rects[i - 1].bottom;
        if (overlap > stats.maxOverlap) stats.maxOverlap = overlap;
        if (rowGap > stats.maxRowGap) stats.maxRowGap = rowGap;
      }
      const lastBottom = rects.length ? rects[rects.length - 1].bottom : listRect.top;
      stats.maxTrailingBlank = Math.max(stats.maxTrailingBlank, Math.abs(listRect.bottom - lastBottom));

      const groupHeaderSpan = Array.from(
        list.querySelectorAll('span[title="Double-click to rename"]')
      ).find((el) => (el.textContent ?? '').includes(groupTitle));
      const groupRoot = groupHeaderSpan?.closest('div[data-index]') as HTMLElement | null;
      if (groupRoot) {
        const groupIndex = children.indexOf(groupRoot);
        if (groupIndex >= 0 && groupIndex < children.length - 1) {
          const groupVisual = groupRoot.firstElementChild as HTMLElement | null;
          const groupRect = (groupVisual ?? groupRoot).getBoundingClientRect();
          const nextTop = children[groupIndex + 1].getBoundingClientRect().top;
          const gapAfter = nextTop - groupRect.bottom;
          stats.minGapAfterGroup = Math.min(stats.minGapAfterGroup, gapAfter);
          stats.maxGapAfterGroup = Math.max(stats.maxGapAfterGroup, gapAfter);
        }
      }

      const sourceSpan = Array.from(list.querySelectorAll('span')).find(
        (el) => (el.textContent ?? '').trim() === sourceTitle
      );
      const sourceRow = sourceSpan?.closest('div[data-index]') as HTMLElement | null;
      if (groupRoot && sourceSpan) {
        const groupText = (groupRoot.textContent ?? '').replace(/\s+/g, ' ').trim();
        const state = groupRoot.contains(sourceSpan)
          ? `in:${groupText}`
          : `out:${sourceRow ? children.indexOf(sourceRow) : -1}:${groupText}`;
        if (state !== stats.currentState) {
          if (stats.currentState !== '') stats.stateTransitions += 1;
          stats.currentState = state;
          stats.states.push(state);
        }
      }

      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, options);
}

async function stopGroupBorderSampler(dashboard: Page): Promise<GroupBorderStats> {
  return dashboard.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__stopGroupBorderSampler = true;
    const raw = w.__groupBorderStats as GroupBorderStats | undefined;
    if (!raw) throw new Error('Group border sampler was not started');
    return {
      ...raw,
      minListHeight: Number.isFinite(raw.minListHeight) ? raw.minListHeight : 0,
      minGapAfterGroup: Number.isFinite(raw.minGapAfterGroup) ? raw.minGapAfterGroup : 0,
      maxGapAfterGroup: Number.isFinite(raw.maxGapAfterGroup) ? raw.maxGapAfterGroup : 0,
    };
  });
}

interface RootOrderStats {
  minListHeight: number;
  maxListHeight: number;
  maxOverlap: number;
  maxRowGap: number;
  maxTrailingBlank: number;
  orderTransitions: number;
  orders: string[];
  frames: number;
}

async function startRootOrderSampler(
  dashboard: Page,
  options: { listSelector: string; titles: string[] }
): Promise<void> {
  await dashboard.evaluate(({ listSelector, titles }) => {
    const w = window as unknown as Record<string, unknown>;
    w.__rootOrderStats = {
      minListHeight: Infinity,
      maxListHeight: 0,
      maxOverlap: 0,
      maxRowGap: 0,
      maxTrailingBlank: 0,
      orderTransitions: 0,
      currentOrder: '',
      orders: [] as string[],
      frames: 0,
    };
    w.__stopRootOrderSampler = false;

    const sample = () => {
      if (w.__stopRootOrderSampler) return;
      const list = document.querySelector(listSelector) as HTMLElement | null;
      if (!list) {
        requestAnimationFrame(sample);
        return;
      }
      const stats = w.__rootOrderStats as {
        minListHeight: number;
        maxListHeight: number;
        maxOverlap: number;
        maxRowGap: number;
        maxTrailingBlank: number;
        orderTransitions: number;
        currentOrder: string;
        orders: string[];
        frames: number;
      };
      const listRect = list.getBoundingClientRect();
      const children = Array.from(list.children) as HTMLElement[];
      const rects = children.map((child) => child.getBoundingClientRect());

      stats.frames += 1;
      stats.minListHeight = Math.min(stats.minListHeight, listRect.height);
      stats.maxListHeight = Math.max(stats.maxListHeight, listRect.height);
      for (let i = 1; i < rects.length; i += 1) {
        const overlap = rects[i - 1].bottom - rects[i].top;
        const rowGap = rects[i].top - rects[i - 1].bottom;
        if (overlap > stats.maxOverlap) stats.maxOverlap = overlap;
        if (rowGap > stats.maxRowGap) stats.maxRowGap = rowGap;
      }
      const lastBottom = rects.length ? rects[rects.length - 1].bottom : listRect.top;
      stats.maxTrailingBlank = Math.max(stats.maxTrailingBlank, Math.abs(listRect.bottom - lastBottom));

      const ordered = titles
        .map((title) => {
          const span = Array.from(list.querySelectorAll('span')).find(
            (el) => (el.textContent ?? '').trim() === title
          );
          const row = span?.closest('div[data-index]') as HTMLElement | null;
          return row ? { title, top: row.getBoundingClientRect().top } : null;
        })
        .filter((entry): entry is { title: string; top: number } => entry !== null)
        .sort((a, b) => a.top - b.top)
        .map((entry) => entry.title);
      const order = ordered.join('>');
      if (order !== stats.currentOrder) {
        if (stats.currentOrder !== '') stats.orderTransitions += 1;
        stats.currentOrder = order;
        stats.orders.push(order);
      }

      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, options);
}

async function stopRootOrderSampler(dashboard: Page): Promise<RootOrderStats> {
  return dashboard.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__stopRootOrderSampler = true;
    const raw = w.__rootOrderStats as RootOrderStats | undefined;
    if (!raw) throw new Error('Root order sampler was not started');
    return {
      ...raw,
      minListHeight: Number.isFinite(raw.minListHeight) ? raw.minListHeight : 0,
    };
  });
}

async function runSeamAndCrossGroupScenario(
  dashboard: Page,
  sw: Worker,
  context: BrowserContext,
  options: {
    prefix: string;
    tabGap: number;
    groupTabGap?: number;
    tabDensity?: 'minified' | 'spacious';
    checkIndicator?: boolean;
  }
) {
  const { prefix, tabGap, groupTabGap, tabDensity, checkIndicator } = options;
  const settings: AppearancePatch = { tabGap };
  if (groupTabGap !== undefined) settings.groupTabGap = groupTabGap;
  if (tabDensity !== undefined) settings.tabDensity = tabDensity;
  await applySettingsAndReload(dashboard, sw, settings);

  const src1Title = `${prefix} Src 1`;
  const src2Title = `${prefix} Src 2`;
  const keepTitle = `${prefix} Keep 1`;
  const dstTitle = `${prefix} Dst 1`;
  await createTabPage(context, src1Title);
  await createTabPage(context, src2Title);
  await createTabPage(context, keepTitle);
  await createTabPage(context, dstTitle);
  await waitForTitle(dashboard, src1Title);
  await waitForTitle(dashboard, src2Title);
  await waitForTitle(dashboard, keepTitle);
  await waitForTitle(dashboard, dstTitle);

  const src1 = await chromeTabByTitle(sw, src1Title);
  const src2 = await chromeTabByTitle(sw, src2Title);
  const keep = await chromeTabByTitle(sw, keepTitle);
  const dst1 = await chromeTabByTitle(sw, dstTitle);
  if (src1.id === undefined || src2.id === undefined || keep.id === undefined || dst1.id === undefined) {
    throw new Error('Missing tab ids');
  }

  const groupATitle = `${prefix} Group A`;
  const groupBTitle = `${prefix} Group B`;
  const groupAId = await groupRealTabs(sw, [src1.id, src2.id, keep.id], groupATitle);
  const groupBId = await groupRealTabs(sw, [dst1.id], groupBTitle);
  await waitForTitle(dashboard, groupATitle);
  await waitForTitle(dashboard, groupBTitle);

  // Cross-group drop must land inside Group B, not be hijacked by the seam above it.
  await dragTo(dashboard, cardForTitle(dashboard, src1Title), cardForTitle(dashboard, dstTitle));
  await expect.poll(async () => {
    const tabs = await getChromeTabs(sw);
    return tabs.find((tab) => tab.id === src1.id)?.groupId;
  }, { timeout: 10_000 }).toBe(groupBId);

  await expect(
    groupHeaderForTitle(dashboard, groupBTitle)
      .locator('xpath=ancestor::div[@data-index][1]')
      .getByText(src1Title, { exact: true })
  ).toBeVisible({ timeout: 10_000 });
  await dashboard.waitForTimeout(100);

  const sampled = await sampleSeamDrag({
    dashboard,
    source: cardForTitle(dashboard, src2Title),
    groupBHeader: groupHeaderForTitle(dashboard, groupBTitle),
    listSelector: '#live-dropzone div.relative.shrink-0',
    panelPrefix: '#live-dropzone',
    tabGap,
  });

  const allowedHeightDelta = Math.max(0, tabGap - (groupTabGap ?? DEFAULT_GROUP_TAB_GAP)) + 4;
  expect(sampled.maxListHeight - sampled.baselineListHeight).toBeLessThanOrEqual(allowedHeightDelta);

  if (checkIndicator) {
    expect(sampled.indicatorSamples.length).toBeGreaterThan(0);
    const expectedY = sampled.groupBBox.y - tabGap / 2;
    for (const indicator of sampled.indicatorSamples) {
      expect(Math.abs(indicator.centerY - expectedY)).toBeLessThanOrEqual(8);
      expect(indicator.centerY).toBeGreaterThanOrEqual(0);
      expect(indicator.centerY).toBeLessThanOrEqual(indicator.viewportHeight);
    }
  }

  await expect.poll(async () => {
    const tabs = await getChromeTabs(sw);
    return tabs.find((tab) => tab.id === src2.id)?.groupId;
  }, { timeout: 10_000 }).toBe(-1);

  const finalTabs = await getChromeTabs(sw);
  const finalSrc1 = finalTabs.find((tab) => tab.id === src1.id);
  const finalSrc2 = finalTabs.find((tab) => tab.id === src2.id);
  const finalKeep = finalTabs.find((tab) => tab.id === keep.id);
  const finalDst = finalTabs.find((tab) => tab.id === dst1.id);
  if (!finalSrc1 || !finalSrc2 || !finalKeep || !finalDst) throw new Error('Missing final tabs');
  expect(finalSrc1.groupId).toBe(groupBId);
  expect(finalKeep.groupId).toBe(groupAId);
  expect(finalDst.groupId).toBe(groupBId);
  expect(finalSrc2.groupId).toBe(-1);

  await expect.poll(async () => {
    const groupABox = await groupHeaderForTitle(dashboard, groupATitle).boundingBox();
    const src2Box = await cardForTitle(dashboard, src2Title).boundingBox();
    const groupBBox = await groupHeaderForTitle(dashboard, groupBTitle).boundingBox();
    return Boolean(groupABox && src2Box && groupBBox && groupABox.y < src2Box.y && src2Box.y < groupBBox.y);
  }, { timeout: 10_000 }).toBe(true);
  expect(groupAId).not.toBe(groupBId);
}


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

    await setTabGap(16);
    const sixteen = await measure();

    expect(sixteen.innerGap).toBe(zero.innerGap);
    expect(sixteen.innerGap).not.toBe('16px');
    expect(sixteen.tabToTabGap - zero.tabToTabGap).toBeGreaterThanOrEqual(14);
    expect(sixteen.tabToGroupGap - zero.tabToGroupGap).toBeGreaterThanOrEqual(14);
  });

  test('67 does not oscillate when dragging a tab onto a group boundary with custom tabGap', async ({ context, serviceWorker, dashboard }) => {
    await serviceWorker.evaluate(async () => {
      const current = await chrome.storage.sync.get(['appearanceSettings']);
      await chrome.storage.sync.set({
        appearanceSettings: {
          ...(current.appearanceSettings ?? {}),
          tabGap: 16,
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
          tabGap: 16,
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
    const seamY = groupBBox.y - 8; // middle of the 16px tabGap seam above Group B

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

    // Only the difference between tabGap (16px) and groupTabGap (4px) = 12px is allowed (plus 4px slack);
    // an extra tab height (+40px or more) means the gap pushed items down while the tab was still in Group A.
    expect(maxListHeight - baselineListHeight).toBeLessThanOrEqual(16);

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

  test('69 applies tabGap spacing across 0, 8, and 16 without changing inner card gap', async ({ context, serviceWorker, dashboard }) => {
    await createTabPage(context, 'E2E Matrix Gap One');
    await createTabPage(context, 'E2E Matrix Gap Two');
    await createTabPage(context, 'E2E Matrix Gap Group Tab');
    await waitForTitle(dashboard, 'E2E Matrix Gap One');
    await waitForTitle(dashboard, 'E2E Matrix Gap Two');
    await waitForTitle(dashboard, 'E2E Matrix Gap Group Tab');

    const groupTab = await chromeTabByTitle(serviceWorker, 'E2E Matrix Gap Group Tab');
    if (groupTab.id === undefined) throw new Error('Missing group tab id');
    await groupRealTabs(serviceWorker, [groupTab.id], 'E2E Matrix Gap Group');

    const measure = async () => {
      const card1 = cardForTitle(dashboard, 'E2E Matrix Gap One');
      const card2 = cardForTitle(dashboard, 'E2E Matrix Gap Two');
      const group = groupHeaderForTitle(dashboard, 'E2E Matrix Gap Group');
      const box1 = await card1.boundingBox();
      const box2 = await card2.boundingBox();
      const groupBox = await group.boundingBox();
      if (!box1 || !box2 || !groupBox) throw new Error('Missing row bounding boxes');

      const innerGap = await card1.evaluate((el) => getComputedStyle(el).gap);
      return {
        innerGap,
        tabToTabGap: box2.y - (box1.y + box1.height),
        tabToGroupGap: groupBox.y - (box2.y + box2.height),
      };
    };

    const results: Array<{ gap: number; innerGap: string; tabToTabGap: number; tabToGroupGap: number }> = [];
    for (const gap of TAB_GAP_MATRIX) {
      await applySettingsAndReload(dashboard, serviceWorker, { tabGap: gap });
      await waitForTitle(dashboard, 'E2E Matrix Gap One');
      await waitForTitle(dashboard, 'E2E Matrix Gap Two');
      await waitForTitle(dashboard, 'E2E Matrix Gap Group');

      const measured = await measure();
      expect(Math.abs(measured.tabToTabGap - gap)).toBeLessThanOrEqual(2);
      expect(Math.abs(measured.tabToGroupGap - gap)).toBeLessThanOrEqual(2);
      results.push({ gap, ...measured });
    }

    for (const result of results) {
      expect(result.innerGap).toBe(results[0].innerGap);
    }
  });

  for (const gap of TAB_GAP_MATRIX) {
    test(`70 (${gap}) does not oscillate when dragging a tab onto a group boundary`, async ({ context, serviceWorker, dashboard }) => {
      await applySettingsAndReload(dashboard, serviceWorker, { tabGap: gap });

      const sourceTitle = `E2E Stable Drag ${gap}`;
      const groupTabTitle = `E2E Stable Group Tab ${gap}`;
      const groupTitle = `E2E Stable Group ${gap}`;
      await createTabPage(context, sourceTitle);
      await createTabPage(context, groupTabTitle);
      await waitForTitle(dashboard, sourceTitle);
      await waitForTitle(dashboard, groupTabTitle);

      const groupTab = await chromeTabByTitle(serviceWorker, groupTabTitle);
      if (groupTab.id === undefined) throw new Error('Missing group tab id');
      await groupRealTabs(serviceWorker, [groupTab.id], groupTitle);
      await waitForTitle(dashboard, groupTitle);

      const source = cardForTitle(dashboard, sourceTitle);
      const targetHeader = groupHeaderForTitle(dashboard, groupTitle);
      const from = await source.boundingBox();
      const to = await targetHeader.boundingBox();
      if (!from || !to) throw new Error('Missing drag bounding boxes');

      const startX = from.x + from.width / 2;
      const startY = from.y + from.height / 2;
      const toX = to.x + to.width / 2;
      const toY = to.y + to.height / 2;

      await dashboard.evaluate((titles) => {
        const samples: boolean[] = [];
        const w = window as unknown as Record<string, unknown>;
        w.__dragSamples = samples;
        w.__stopSampling = false;
        const sample = () => {
          if (w.__stopSampling) return;
          const cardSpan = Array.from(document.querySelectorAll('span')).find(
            (el) => el.textContent === titles.sourceTitle
          );
          const groupHeaderSpan = Array.from(document.querySelectorAll('span[title="Double-click to rename"]')).find(
            (el) => el.textContent === titles.groupTitle
          );
          const groupRoot = groupHeaderSpan?.closest('div[data-index]');
          const isInsideGroup = Boolean(cardSpan && groupRoot && groupRoot.contains(cardSpan));
          samples.push(isInsideGroup);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }, { sourceTitle, groupTitle });

      await dashboard.mouse.move(startX, startY);
      await dashboard.mouse.down();
      await dashboard.mouse.move(startX, startY + 12, { steps: 4 });
      await dashboard.mouse.move(toX, toY, { steps: 12 });
      await dashboard.waitForTimeout(350);

      const flips = await dashboard.evaluate(() => {
        const w = window as unknown as Record<string, unknown>;
        w.__stopSampling = true;
        const samples = (w.__dragSamples as boolean[]) ?? [];
        let count = 0;
        for (let i = 1; i < samples.length; i += 1) {
          if (samples[i] !== samples[i - 1]) count += 1;
        }
        return count;
      });

      await dashboard.mouse.up();
      expect(flips).toBeLessThanOrEqual(1);
    });
  }

  for (const gap of TAB_GAP_MATRIX) {
    test(`71 (${gap}) drops into Group B directly and ungroups into the seam without height spike`, async ({ context, serviceWorker, dashboard }) => {
      await runSeamAndCrossGroupScenario(dashboard, serviceWorker, context, {
        prefix: `E2E Matrix ${gap}`,
        tabGap: gap,
        checkIndicator: true,
      });
    });
  }

  test('72 keeps seam drop and height stability with tabGap 0 and groupTabGap 16', async ({ context, serviceWorker, dashboard }) => {
    await runSeamAndCrossGroupScenario(dashboard, serviceWorker, context, {
      prefix: 'E2E Inverse A',
      tabGap: 0,
      groupTabGap: 16,
    });
  });

  test('73 keeps seam drop and height stability with tabGap 16 and groupTabGap 0', async ({ context, serviceWorker, dashboard }) => {
    await runSeamAndCrossGroupScenario(dashboard, serviceWorker, context, {
      prefix: 'E2E Inverse B',
      tabGap: 16,
      groupTabGap: 0,
    });
  });

  for (const density of ['minified', 'spacious'] as const) {
    test(`74 keeps seam drop and cross-group hitboxes with tabDensity ${density}`, async ({ context, serviceWorker, dashboard }) => {
      await runSeamAndCrossGroupScenario(dashboard, serviceWorker, context, {
        prefix: `E2E Density ${density}`,
        tabGap: 8,
        tabDensity: density,
      });
    });
  }

  test('75 seam drop between collapsed consecutive groups ungroups at the right index', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8 });

    await createTabPage(context, 'E2E Collapsed A1');
    await createTabPage(context, 'E2E Collapsed B1');
    await createTabPage(context, 'E2E Collapsed C1');
    await createTabPage(context, 'E2E Collapsed C2');
    await waitForTitle(dashboard, 'E2E Collapsed A1');
    await waitForTitle(dashboard, 'E2E Collapsed B1');
    await waitForTitle(dashboard, 'E2E Collapsed C1');
    await waitForTitle(dashboard, 'E2E Collapsed C2');

    const tabA = await chromeTabByTitle(serviceWorker, 'E2E Collapsed A1');
    const tabB = await chromeTabByTitle(serviceWorker, 'E2E Collapsed B1');
    const tabC1 = await chromeTabByTitle(serviceWorker, 'E2E Collapsed C1');
    const tabC2 = await chromeTabByTitle(serviceWorker, 'E2E Collapsed C2');
    if (tabA.id === undefined || tabB.id === undefined || tabC1.id === undefined || tabC2.id === undefined) {
      throw new Error('Missing tab ids');
    }

    const groupAId = await groupRealTabs(serviceWorker, [tabA.id], 'E2E Collapsed Group A');
    const groupBId = await groupRealTabs(serviceWorker, [tabB.id], 'E2E Collapsed Group B');
    await groupRealTabs(serviceWorker, [tabC1.id, tabC2.id], 'E2E Collapsed Group C');
    await serviceWorker.evaluate(async (ids) => {
      for (const id of ids) {
        await chrome.tabGroups.update(id, { collapsed: true });
      }
    }, [groupAId, groupBId]);

    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await waitForTitle(dashboard, 'E2E Collapsed Group A');
    await waitForTitle(dashboard, 'E2E Collapsed Group B');
    await waitForTitle(dashboard, 'E2E Collapsed Group C');
    await expect(dashboard.getByText('E2E Collapsed A1', { exact: true })).toHaveCount(0);
    await expect(dashboard.getByText('E2E Collapsed B1', { exact: true })).toHaveCount(0);
    await waitForTitle(dashboard, 'E2E Collapsed C1');

    await sampleSeamDrag({
      dashboard,
      source: cardForTitle(dashboard, 'E2E Collapsed C1'),
      groupBHeader: groupHeaderForTitle(dashboard, 'E2E Collapsed Group B'),
      listSelector: '#live-dropzone div.relative.shrink-0',
      panelPrefix: '#live-dropzone',
      tabGap: 8,
    });

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === tabC1.id)?.groupId;
    }, { timeout: 10_000 }).toBe(-1);

    const finalTabs = await getChromeTabs(serviceWorker);
    const finalA = finalTabs.find((tab) => tab.id === tabA.id);
    const finalB = finalTabs.find((tab) => tab.id === tabB.id);
    const finalC1 = finalTabs.find((tab) => tab.id === tabC1.id);
    if (!finalA || !finalB || !finalC1) throw new Error('Missing final tabs');
    expect(finalC1.groupId).toBe(-1);
    expect(finalC1.index ?? 0).toBeGreaterThan(finalA.index ?? 0);
    expect(finalC1.index ?? 0).toBeLessThan(finalB.index ?? 0);
  });

  test('76 upward seam drag from Group B ungroups cleanly without height spike', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8 });

    await createTabPage(context, 'E2E Upward A1');
    await createTabPage(context, 'E2E Upward B1');
    await createTabPage(context, 'E2E Upward B2');
    await waitForTitle(dashboard, 'E2E Upward A1');
    await waitForTitle(dashboard, 'E2E Upward B1');
    await waitForTitle(dashboard, 'E2E Upward B2');

    const tabA = await chromeTabByTitle(serviceWorker, 'E2E Upward A1');
    const tabB1 = await chromeTabByTitle(serviceWorker, 'E2E Upward B1');
    const tabB2 = await chromeTabByTitle(serviceWorker, 'E2E Upward B2');
    if (tabA.id === undefined || tabB1.id === undefined || tabB2.id === undefined) {
      throw new Error('Missing tab ids');
    }

    await groupRealTabs(serviceWorker, [tabA.id], 'E2E Upward Group A');
    await groupRealTabs(serviceWorker, [tabB1.id, tabB2.id], 'E2E Upward Group B');
    await waitForTitle(dashboard, 'E2E Upward Group A');
    await waitForTitle(dashboard, 'E2E Upward Group B');

    const sampled = await sampleSeamDrag({
      dashboard,
      source: cardForTitle(dashboard, 'E2E Upward B1'),
      groupBHeader: groupHeaderForTitle(dashboard, 'E2E Upward Group B'),
      listSelector: '#live-dropzone div.relative.shrink-0',
      panelPrefix: '#live-dropzone',
      tabGap: 8,
    });

    const allowedHeightDelta = Math.max(0, 8 - DEFAULT_GROUP_TAB_GAP) + 4;
    expect(sampled.maxListHeight - sampled.baselineListHeight).toBeLessThanOrEqual(allowedHeightDelta);

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === tabB1.id)?.groupId;
    }, { timeout: 10_000 }).toBe(-1);

    const finalTabs = await getChromeTabs(serviceWorker);
    const finalA = finalTabs.find((tab) => tab.id === tabA.id);
    const finalB1 = finalTabs.find((tab) => tab.id === tabB1.id);
    const finalB2 = finalTabs.find((tab) => tab.id === tabB2.id);
    if (!finalA || !finalB1 || !finalB2) throw new Error('Missing final tabs');
    expect(finalB1.groupId).toBe(-1);
    expect(finalB1.index ?? 0).toBeGreaterThan(finalA.index ?? 0);
    expect(finalB1.index ?? 0).toBeLessThan(finalB2.index ?? 0);
  });

  test('77 keeps seam drop and height stable between consecutive Vault groups', async ({ serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-group-a', 'E2E Vault Group A', [
        makeVaultTab('vault-tab-a1', 'E2E Vault A1', 'https://vault-a1.test/'),
        makeVaultTab('vault-tab-a2', 'E2E Vault A2', 'https://vault-a2.test/'),
      ]),
      makeVaultGroup('vault-group-b', 'E2E Vault Group B', [
        makeVaultTab('vault-tab-b1', 'E2E Vault B1', 'https://vault-b1.test/'),
      ]),
    ], { tabGap: 16 });

    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Vault Group A').first()).toBeVisible({ timeout: 10_000 });
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Vault Group B').first()).toBeVisible({ timeout: 10_000 });
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Vault A2', { exact: true })).toBeVisible();

    const groupBHeader = dashboard
      .locator('#vault-dropzone span[title="Double-click to rename"]')
      .filter({ hasText: 'E2E Vault Group B' })
      .first()
      .locator('xpath=ancestor::div[contains(@class,"cursor-grab")][1]');

    const sampled = await sampleSeamDrag({
      dashboard,
      source: cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E Vault A2'),
      groupBHeader,
      listSelector: '#vault-dropzone div.relative.shrink-0',
      panelPrefix: '#vault-dropzone',
      tabGap: 16,
    });

    const allowedHeightDelta = Math.max(0, 16 - DEFAULT_GROUP_TAB_GAP) + 4;
    expect(sampled.maxListHeight - sampled.baselineListHeight).toBeLessThanOrEqual(allowedHeightDelta);

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string; tabs?: Array<{ id?: string }> }>>(
        serviceWorker,
        'vault_local'
      );
      if (!items) return false;
      const groupAIndex = items.findIndex((item) => item.id === 'vault-group-a');
      const groupBIndex = items.findIndex((item) => item.id === 'vault-group-b');
      const looseIndex = items.findIndex((item) => item.id === 'vault-tab-a2');
      const groupATabs = items[groupAIndex]?.tabs?.map((tab) => tab.id) ?? [];
      return (
        groupAIndex !== -1 &&
        groupBIndex !== -1 &&
        looseIndex !== -1 &&
        groupAIndex < looseIndex &&
        looseIndex < groupBIndex &&
        !groupATabs.includes('vault-tab-a2')
      );
    }, { timeout: 10_000 }).toBe(true);
  });

  const GROUP_BOTTOM_TAB_GAPS = [0, 2, 4, 8, 16] as const;

  for (const gap of GROUP_BOTTOM_TAB_GAPS) {
    test(`78 (${gap}) enters a group at its bottom border without oscillation, overlap, or height spikes`, async ({ context, serviceWorker, dashboard }) => {
      await applySettingsAndReload(dashboard, serviceWorker, { tabGap: gap, groupTabGap: DEFAULT_GROUP_TAB_GAP });
      const prefix = `E2E Enter ${gap}`;
      const groupTitle = `${prefix} Group`;
      const g1Title = `${prefix} G1`;
      const g2Title = `${prefix} G2`;
      const sourceTitle = `${prefix} U`;
      const belowTitle = `${prefix} V`;

      for (const title of [g1Title, g2Title, sourceTitle, belowTitle]) {
        await createTabPage(context, title);
      }
      for (const title of [g1Title, g2Title, sourceTitle, belowTitle]) {
        await waitForTitle(dashboard, title);
      }
      const g1 = await chromeTabByTitle(serviceWorker, g1Title);
      const g2 = await chromeTabByTitle(serviceWorker, g2Title);
      const sourceTab = await chromeTabByTitle(serviceWorker, sourceTitle);
      if (g1.id === undefined || g2.id === undefined || sourceTab.id === undefined) {
        throw new Error('Missing tab ids');
      }
      const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id], groupTitle);
      await waitForTitle(dashboard, groupTitle);

      const source = cardForTitle(dashboard, sourceTitle);
      const lastGroupTab = cardForTitle(dashboard, g2Title);
      const groupHeader = groupHeaderForTitle(dashboard, groupTitle);
      const [from, lastBox, headerBox] = await Promise.all([
        waitForStableBox(source),
        waitForStableBox(lastGroupTab),
        waitForStableBox(groupHeader),
      ]);
      const baseline = await getListHeight(dashboard, '#live-dropzone div.relative.shrink-0');
      await startGroupBorderSampler(dashboard, {
        listSelector: '#live-dropzone div.relative.shrink-0',
        sourceTitle,
        groupTitle,
      });

      const x = headerBox.x + headerBox.width / 2;
      const targetY = lastBox.y + lastBox.height;
      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await dashboard.mouse.down();
      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 });
      await dashboard.mouse.move(x, targetY, { steps: 12 });
      await dashboard.waitForTimeout(200);
      for (let i = 0; i < 8; i += 1) {
        await dashboard.mouse.move(x, targetY + (i % 2 === 0 ? 2 : -2));
        await dashboard.waitForTimeout(80);
      }
      await dashboard.mouse.up();
      await dashboard.waitForTimeout(250);

      const stats = await stopGroupBorderSampler(dashboard);
      const finalHeight = await getListHeight(dashboard, '#live-dropzone div.relative.shrink-0');
      const expectedFinal = baseline + (DEFAULT_GROUP_TAB_GAP - gap);

      expect(stats.frames).toBeGreaterThan(0);
      expect(Math.abs(finalHeight - expectedFinal)).toBeLessThanOrEqual(2);
      expect(stats.minListHeight).toBeGreaterThanOrEqual(Math.min(baseline, expectedFinal) - 1.5);
      expect(stats.maxListHeight).toBeLessThanOrEqual(Math.max(baseline, expectedFinal) + 1.5);
      expect(stats.maxOverlap).toBeLessThanOrEqual(1);
      expect(stats.maxRowGap).toBeLessThanOrEqual(1);
      expect(stats.maxTrailingBlank).toBeLessThanOrEqual(1);
      expect(Math.abs(stats.minGapAfterGroup - gap)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(stats.maxGapAfterGroup - gap)).toBeLessThanOrEqual(1.5);
      expect(stats.stateTransitions).toBeLessThanOrEqual(1);

      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        return tabs.find((tab) => tab.id === sourceTab.id)?.groupId;
      }, { timeout: 10_000 }).toBe(groupId);

      const groupRoot = groupHeader.locator('xpath=ancestor::div[@data-index][1]');
      await expect(groupRoot.getByText(sourceTitle, { exact: true })).toBeVisible({ timeout: 10_000 });
      const [g1Box, g2Box, sourceBox] = await Promise.all([
        cardForTitle(dashboard, g1Title).boundingBox(),
        cardForTitle(dashboard, g2Title).boundingBox(),
        cardForTitle(dashboard, sourceTitle).boundingBox(),
      ]);
      if (!g1Box || !g2Box || !sourceBox) throw new Error('Missing final tab boxes');
      expect(g1Box.y).toBeLessThan(g2Box.y);
      expect(g2Box.y).toBeLessThan(sourceBox.y);
    });
  }

  for (const gap of GROUP_BOTTOM_TAB_GAPS) {
    test(`79 (${gap}) exits a group across its bottom border without oscillation, overlap, or extra space`, async ({ context, serviceWorker, dashboard }) => {
      await applySettingsAndReload(dashboard, serviceWorker, { tabGap: gap, groupTabGap: DEFAULT_GROUP_TAB_GAP });
      const prefix = `E2E Exit ${gap}`;
      const groupTitle = `${prefix} Group`;
      const g1Title = `${prefix} G1`;
      const g2Title = `${prefix} G2`;
      const belowTitle = `${prefix} V`;

      for (const title of [g1Title, g2Title, belowTitle]) {
        await createTabPage(context, title);
      }
      for (const title of [g1Title, g2Title, belowTitle]) {
        await waitForTitle(dashboard, title);
      }
      const g1 = await chromeTabByTitle(serviceWorker, g1Title);
      const g2 = await chromeTabByTitle(serviceWorker, g2Title);
      if (g1.id === undefined || g2.id === undefined) throw new Error('Missing tab ids');
      const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id], groupTitle);
      await waitForTitle(dashboard, groupTitle);

      const source = cardForTitle(dashboard, g2Title);
      const target = cardForTitle(dashboard, belowTitle);
      const [from, to] = await Promise.all([
        waitForStableBox(source),
        waitForStableBox(target),
      ]);
      const baseline = await getListHeight(dashboard, '#live-dropzone div.relative.shrink-0');
      await startGroupBorderSampler(dashboard, {
        listSelector: '#live-dropzone div.relative.shrink-0',
        sourceTitle: g2Title,
        groupTitle,
      });

      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await dashboard.mouse.down();
      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 });
      await dashboard.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
      await dashboard.waitForTimeout(200);
      for (let i = 0; i < 8; i += 1) {
        await dashboard.mouse.move(to.x + to.width / 2, to.y + to.height / 2 + (i % 2 === 0 ? 2 : -2));
        await dashboard.waitForTimeout(100);
      }
      await dashboard.mouse.up();
      await dashboard.waitForTimeout(250);

      const stats = await stopGroupBorderSampler(dashboard);
      const finalHeight = await getListHeight(dashboard, '#live-dropzone div.relative.shrink-0');
      const expectedFinal = baseline + (gap - DEFAULT_GROUP_TAB_GAP);

      expect(stats.frames).toBeGreaterThan(0);
      expect(Math.abs(finalHeight - expectedFinal)).toBeLessThanOrEqual(2);
      expect(stats.minListHeight).toBeGreaterThanOrEqual(Math.min(baseline, expectedFinal) - 1.5);
      expect(stats.maxListHeight).toBeLessThanOrEqual(Math.max(baseline, expectedFinal) + 1.5);
      expect(stats.maxOverlap).toBeLessThanOrEqual(1);
      expect(stats.maxRowGap).toBeLessThanOrEqual(1);
      expect(stats.maxTrailingBlank).toBeLessThanOrEqual(1);
      expect(Math.abs(stats.minGapAfterGroup - gap)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(stats.maxGapAfterGroup - gap)).toBeLessThanOrEqual(1.5);
      expect(stats.stateTransitions).toBeLessThanOrEqual(2);

      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        return tabs.find((tab) => tab.id === g2.id)?.groupId;
      }, { timeout: 10_000 }).toBe(-1);

      const groupRoot = groupHeaderForTitle(dashboard, groupTitle).locator('xpath=ancestor::div[@data-index][1]');
      await expect(groupRoot.getByText(g2Title, { exact: true })).toHaveCount(0);
      const [vBox, g2Box] = await Promise.all([
        cardForTitle(dashboard, belowTitle).boundingBox(),
        cardForTitle(dashboard, g2Title).boundingBox(),
      ]);
      if (!vBox || !g2Box) throw new Error('Missing final tab boxes');
      expect(vBox.y).toBeLessThan(g2Box.y);
    });
  }

  for (const gap of GROUP_BOTTOM_TAB_GAPS) {
    test(`80 (${gap}) reorders root tabs under pointer jitter without oscillation or height changes`, async ({ context, serviceWorker, dashboard }) => {
      await applySettingsAndReload(dashboard, serviceWorker, { tabGap: gap });
      const prefix = `E2E Root ${gap}`;
      const aTitle = `${prefix} A`;
      const bTitle = `${prefix} B`;
      const cTitle = `${prefix} C`;
      for (const title of [aTitle, bTitle, cTitle]) await createTabPage(context, title);
      for (const title of [aTitle, bTitle, cTitle]) await waitForTitle(dashboard, title);

      const source = cardForTitle(dashboard, aTitle);
      const target = cardForTitle(dashboard, cTitle);
      const [from, to] = await Promise.all([
        waitForStableBox(source),
        waitForStableBox(target),
      ]);
      const baseline = await getListHeight(dashboard, '#live-dropzone div.relative.shrink-0');
      await startRootOrderSampler(dashboard, {
        listSelector: '#live-dropzone div.relative.shrink-0',
        titles: [aTitle, bTitle, cTitle],
      });

      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await dashboard.mouse.down();
      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 });
      await dashboard.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
      await dashboard.waitForTimeout(150);
      for (let i = 0; i < 8; i += 1) {
        await dashboard.mouse.move(to.x + to.width / 2, to.y + to.height / 2 + (i % 2 === 0 ? 3 : -3));
        await dashboard.waitForTimeout(80);
      }
      await dashboard.mouse.up();
      await dashboard.waitForTimeout(200);

      const stats = await stopRootOrderSampler(dashboard);
      const finalHeight = await getListHeight(dashboard, '#live-dropzone div.relative.shrink-0');
      const expectedOrder = `${bTitle}>${cTitle}>${aTitle}`;

      expect(stats.frames).toBeGreaterThan(0);
      expect(Math.abs(finalHeight - baseline)).toBeLessThanOrEqual(1);
      expect(stats.minListHeight).toBeGreaterThanOrEqual(baseline - 1.5);
      expect(stats.maxListHeight).toBeLessThanOrEqual(baseline + 1.5);
      expect(stats.maxOverlap).toBeLessThanOrEqual(1);
      expect(stats.maxRowGap).toBeLessThanOrEqual(1);
      expect(stats.maxTrailingBlank).toBeLessThanOrEqual(1);
      expect(stats.orderTransitions).toBeLessThanOrEqual(2);
      expect(stats.orders[stats.orders.length - 1]).toBe(expectedOrder);

      const [aBox, bBox, cBox] = await Promise.all([
        cardForTitle(dashboard, aTitle).boundingBox(),
        cardForTitle(dashboard, bTitle).boundingBox(),
        cardForTitle(dashboard, cTitle).boundingBox(),
      ]);
      if (!aBox || !bBox || !cBox) throw new Error('Missing final tab boxes');
      expect(bBox.y).toBeLessThan(cBox.y);
      expect(cBox.y).toBeLessThan(aBox.y);
    });
  }

  test('81 reorders tabs inside a group under pointer jitter without oscillation or height changes', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 2, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    const groupTitle = 'E2E Inner Group';
    const g1Title = 'E2E Inner G1';
    const g2Title = 'E2E Inner G2';
    const g3Title = 'E2E Inner G3';
    const belowTitle = 'E2E Inner Below';
    for (const title of [g1Title, g2Title, g3Title, belowTitle]) await createTabPage(context, title);
    for (const title of [g1Title, g2Title, g3Title, belowTitle]) await waitForTitle(dashboard, title);
    const g1 = await chromeTabByTitle(serviceWorker, g1Title);
    const g2 = await chromeTabByTitle(serviceWorker, g2Title);
    const g3 = await chromeTabByTitle(serviceWorker, g3Title);
    if (g1.id === undefined || g2.id === undefined || g3.id === undefined) throw new Error('Missing tab ids');
    const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id, g3.id], groupTitle);
    await waitForTitle(dashboard, groupTitle);

    const source = cardForTitle(dashboard, g1Title);
    const target = cardForTitle(dashboard, g3Title);
    const [from, to] = await Promise.all([
      waitForStableBox(source),
      waitForStableBox(target),
    ]);
    const baseline = await getListHeight(dashboard, '#live-dropzone div.relative.shrink-0');
    await startGroupBorderSampler(dashboard, {
      listSelector: '#live-dropzone div.relative.shrink-0',
      sourceTitle: g1Title,
      groupTitle,
    });

    await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 });
    await dashboard.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
    await dashboard.waitForTimeout(150);
    for (let i = 0; i < 8; i += 1) {
      await dashboard.mouse.move(to.x + to.width / 2, to.y + to.height / 2 + (i % 2 === 0 ? 2 : -2));
      await dashboard.waitForTimeout(80);
    }
    await dashboard.mouse.up();
    await dashboard.waitForTimeout(200);

    const stats = await stopGroupBorderSampler(dashboard);
    const finalHeight = await getListHeight(dashboard, '#live-dropzone div.relative.shrink-0');
    expect(stats.frames).toBeGreaterThan(0);
    expect(Math.abs(finalHeight - baseline)).toBeLessThanOrEqual(1);
    expect(stats.minListHeight).toBeGreaterThanOrEqual(baseline - 1.5);
    expect(stats.maxListHeight).toBeLessThanOrEqual(baseline + 1.5);
    expect(stats.maxOverlap).toBeLessThanOrEqual(1);
    expect(stats.maxRowGap).toBeLessThanOrEqual(1);
    expect(stats.maxTrailingBlank).toBeLessThanOrEqual(1);
    expect(Math.abs(stats.minGapAfterGroup - 2)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(stats.maxGapAfterGroup - 2)).toBeLessThanOrEqual(1.5);
    expect(stats.stateTransitions).toBeLessThanOrEqual(2);

    const finalTabs = await getChromeTabs(serviceWorker);
    for (const title of [g1Title, g2Title, g3Title]) {
      expect(finalTabs.find((tab) => tab.title === title)?.groupId).toBe(groupId);
    }
    const [g2Box, g3Box, g1Box] = await Promise.all([
      cardForTitle(dashboard, g2Title).boundingBox(),
      cardForTitle(dashboard, g3Title).boundingBox(),
      cardForTitle(dashboard, g1Title).boundingBox(),
    ]);
    if (!g1Box || !g2Box || !g3Box) throw new Error('Missing final tab boxes');
    expect(g2Box.y).toBeLessThan(g3Box.y);
    expect(g3Box.y).toBeLessThan(g1Box.y);
  });

  test('82 enters a vault group at its bottom border without oscillation, overlap, or height spikes', async ({ serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-enter-group', 'E2E Vault Enter Group', [
        makeVaultTab('vault-enter-g1', 'E2E Vault Enter G1', 'https://vault-enter-g1.test/'),
        makeVaultTab('vault-enter-g2', 'E2E Vault Enter G2', 'https://vault-enter-g2.test/'),
      ]),
      makeVaultTab('vault-enter-u', 'E2E Vault Enter U', 'https://vault-enter-u.test/'),
      makeVaultTab('vault-enter-v', 'E2E Vault Enter V', 'https://vault-enter-v.test/'),
    ], { tabGap: 2 });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');

    const groupTitle = 'E2E Vault Enter Group';
    const sourceTitle = 'E2E Vault Enter U';
    const g2Title = 'E2E Vault Enter G2';
    const vault = '#vault-dropzone';
    await expect(dashboard.locator(vault).getByText(groupTitle).first()).toBeVisible({ timeout: 10_000 });
    await expect(dashboard.locator(vault).getByText(sourceTitle, { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(dashboard.locator(vault).getByText('E2E Vault Enter V', { exact: true })).toBeVisible({ timeout: 10_000 });

    const source = cardForTitleInPanel(dashboard, vault, sourceTitle);
    const lastGroupTab = cardForTitleInPanel(dashboard, vault, g2Title);
    const groupHeader = dashboard
      .locator('#vault-dropzone span[title="Double-click to rename"]')
      .filter({ hasText: groupTitle })
      .first()
      .locator('xpath=ancestor::div[contains(@class,"cursor-grab")][1]');
    const [from, lastBox, headerBox] = await Promise.all([
      waitForStableBox(source),
      waitForStableBox(lastGroupTab),
      waitForStableBox(groupHeader),
    ]);
    const baseline = await getListHeight(dashboard, '#vault-dropzone div.relative.shrink-0');
    await startGroupBorderSampler(dashboard, {
      listSelector: '#vault-dropzone div.relative.shrink-0',
      sourceTitle,
      groupTitle,
    });

    const x = headerBox.x + headerBox.width / 2;
    const targetY = lastBox.y + lastBox.height;
    await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 });
    await dashboard.mouse.move(x, targetY, { steps: 12 });
    await dashboard.waitForTimeout(200);
    for (let i = 0; i < 8; i += 1) {
      await dashboard.mouse.move(x, targetY + (i % 2 === 0 ? 2 : -2));
      await dashboard.waitForTimeout(80);
    }
    await dashboard.mouse.up();
    await dashboard.waitForTimeout(250);

    const stats = await stopGroupBorderSampler(dashboard);
    const finalHeight = await getListHeight(dashboard, '#vault-dropzone div.relative.shrink-0');
    const expectedFinal = baseline + (DEFAULT_GROUP_TAB_GAP - 2);
    expect(stats.frames).toBeGreaterThan(0);
    expect(Math.abs(finalHeight - expectedFinal)).toBeLessThanOrEqual(2);
    expect(stats.minListHeight).toBeGreaterThanOrEqual(Math.min(baseline, expectedFinal) - 1.5);
    expect(stats.maxListHeight).toBeLessThanOrEqual(Math.max(baseline, expectedFinal) + 1.5);
    expect(stats.maxOverlap).toBeLessThanOrEqual(1);
    expect(stats.maxRowGap).toBeLessThanOrEqual(1);
    expect(stats.maxTrailingBlank).toBeLessThanOrEqual(1);
    expect(Math.abs(stats.minGapAfterGroup - 2)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(stats.maxGapAfterGroup - 2)).toBeLessThanOrEqual(1.5);
    expect(stats.stateTransitions).toBeLessThanOrEqual(1);

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string; tabs?: Array<{ id?: string }> }>>(
        serviceWorker,
        'vault_local'
      );
      const group = items?.find((item) => item.id === 'vault-enter-group');
      return (group?.tabs ?? []).map((tab) => tab.id).join(',');
    }, { timeout: 10_000 }).toBe('vault-enter-g1,vault-enter-g2,vault-enter-u');

    const items = await readLocalStorage<Array<{ id?: string; tabs?: Array<{ id?: string }> }>>(
      serviceWorker,
      'vault_local'
    );
    expect(items?.some((item) => item.id === 'vault-enter-u')).toBe(false);
    expect(items?.some((item) => item.id === 'vault-enter-v')).toBe(true);
  });
});
