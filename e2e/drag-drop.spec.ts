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
  routeHtmlPage,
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

async function runUiScaleDragScenario(
  dashboard: Page,
  sw: Worker,
  context: BrowserContext,
  uiScale: number
): Promise<void> {
  await applySettingsAndReload(dashboard, sw, {
    uiScale,
    tabGap: 8,
    groupTabGap: DEFAULT_GROUP_TAB_GAP,
  });
  if (uiScale > 1) {
    await dashboard.setViewportSize({ width: 1280, height: 1200 });
  }
  const suffix = String(uiScale);
  const g1Title = `E2E Scaled ${suffix} G1`;
  const g2Title = `E2E Scaled ${suffix} G2`;
  const vTitle = `E2E Scaled ${suffix} V`;
  const groupTitle = `E2E Scaled ${suffix} Group`;
  for (const title of [g1Title, g2Title, vTitle]) await createTabPage(context, title);
  for (const title of [g1Title, g2Title, vTitle]) await waitForTitle(dashboard, title);

  const g1 = await chromeTabByTitle(sw, g1Title);
  const g2 = await chromeTabByTitle(sw, g2Title);
  const vTab = await chromeTabByTitle(sw, vTitle);
  if (g1.id === undefined || g2.id === undefined || vTab.id === undefined) throw new Error('Missing tab ids');
  await groupRealTabs(sw, [g1.id, g2.id], groupTitle);
  await waitForTitle(dashboard, groupTitle);

  const layout = await dashboard.evaluate(({ g1Title: t1, g2Title: t2, vTitle: tv }) => {
    const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
    const rowTitle = (row: HTMLElement, title: string) => Array.from(row.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === title);
    const groupRow = rows.find((row) => rowTitle(row, t1));
    const vRow = rows.find((row) => rowTitle(row, tv));
    if (!groupRow || !vRow) return null;
    const groupVisual = groupRow.firstElementChild as HTMLElement;
    const vVisual = vRow.firstElementChild as HTMLElement;
    const g2El = Array.from(groupVisual.querySelectorAll<HTMLElement>('[data-tab-id]')).find((el) =>
      Array.from(el.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === t2)
    );
    const gr = groupVisual.getBoundingClientRect();
    const vr = vVisual.getBoundingClientRect();
    const g2r = g2El?.getBoundingClientRect();
    if (!g2r) return null;
    return {
      vRowIndex: rows.indexOf(vRow),
      vRect: { top: vr.top, bottom: vr.bottom, height: vr.height, left: vr.left, width: vr.width },
      g2Rect: { top: g2r.top, bottom: g2r.bottom, height: g2r.height, width: g2r.width },
      g2TabId: g2El?.getAttribute('data-tab-id') ?? '',
      groupLeft: gr.left,
      groupWidth: gr.width,
    };
  }, { g1Title, g2Title, vTitle });
  if (!layout) throw new Error('Missing scaled layout');

  const x = layout.groupLeft + layout.groupWidth / 2;
  const startY = layout.g2Rect.top + layout.g2Rect.height / 2;
  const targetY = layout.vRect.top + layout.vRect.height * 0.75;
  await dashboard.mouse.move(x, startY);
  await dashboard.mouse.down();
  await dashboard.mouse.move(x, startY + 12, { steps: 4 });
  await dashboard.mouse.move(x, targetY, { steps: 12 });
  await dashboard.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));

  const preview = await dashboard.evaluate(({ vTitle: tv, g2TabId, g2Title: activeTitle }) => {
    const panel = document.getElementById('live-dropzone') as HTMLElement | null;
    if (!panel) return null;
    const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
      (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
    );
    const rowTitle = (row: HTMLElement, title: string) =>
      Array.from(row.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === title);
    const vRow = rows.find((row) => rowTitle(row, tv));
    const activeEl = panel.querySelector<HTMLElement>(`[data-tab-id="${g2TabId}"]`);
    if (!vRow || !activeEl) return null;
    const activeRow = activeEl.closest<HTMLElement>('[data-root-item-id]');
    const island = activeEl.closest<HTMLElement>('[data-island-id]');
    const vRect = (vRow.firstElementChild as HTMLElement).getBoundingClientRect();
    const aRect = activeEl.getBoundingClientRect();
    const overlayEl = Array.from(document.querySelectorAll<HTMLElement>('.scale-105')).find(
      (el) =>
        (el.textContent ?? '').includes(activeTitle) &&
        !el.closest('[data-tab-id]') &&
        el.getBoundingClientRect().width > 0
    );
    const oRect = overlayEl?.getBoundingClientRect();
    return {
      container: island ? (island.dataset.islandId ?? '') : 'root',
      index: activeRow ? rows.indexOf(activeRow) : -1,
      vIndex: rows.indexOf(vRow),
      vRect: { bottom: vRect.bottom, left: vRect.left, width: vRect.width },
      aRect: { top: aRect.top, left: aRect.left, width: aRect.width, height: aRect.height },
      overlay: oRect
        ? {
            centerX: (oRect.left + oRect.right) / 2,
            centerY: (oRect.top + oRect.bottom) / 2,
            width: oRect.width,
            height: oRect.height,
          }
        : null,
    };
  }, { vTitle, g2TabId: layout.g2TabId, g2Title });
  if (!preview) throw new Error('Missing scaled drag preview');
  expect(preview.container).toBe('root');
  expect(preview.vIndex).toBe(layout.vRowIndex);
  expect(preview.index).toBe(layout.vRowIndex + 1);
  expect(preview.aRect.top).toBeGreaterThanOrEqual(preview.vRect.bottom - 1);
  expect(Math.abs((preview.aRect.top - preview.vRect.bottom) - 8 * uiScale)).toBeLessThanOrEqual(2 + 2 * uiScale);
  expect(Math.abs(preview.aRect.left - preview.vRect.left)).toBeLessThanOrEqual(3);
  expect(Math.abs(preview.aRect.width - preview.vRect.width)).toBeLessThanOrEqual(3);
  expect(preview.overlay).not.toBeNull();
  if (preview.overlay) {
    expect(Math.abs(preview.overlay.centerX - x)).toBeLessThanOrEqual(4 + 2 * uiScale);
    expect(Math.abs(preview.overlay.centerY - targetY)).toBeLessThanOrEqual(4 + 2 * uiScale);
    expect(Math.abs(preview.overlay.width - layout.g2Rect.width * 1.05)).toBeLessThanOrEqual(6 + 2 * uiScale);
    expect(Math.abs(preview.overlay.height - layout.g2Rect.height * 1.05)).toBeLessThanOrEqual(6 + 2 * uiScale);
  }

  await dashboard.mouse.up();
  await expect.poll(async () => {
    const tabs = await getChromeTabs(sw);
    return tabs.find((tab) => tab.id === g2.id)?.groupId;
  }, { timeout: 10_000 }).toBe(-1);
  const finalTabs = await getChromeTabs(sw);
  const finalV = finalTabs.find((tab) => tab.id === vTab.id);
  const finalG2 = finalTabs.find((tab) => tab.id === g2.id);
  if (!finalV || !finalG2) throw new Error('Missing final tabs');
  expect(finalV.index ?? 0).toBeLessThan(finalG2.index ?? 0);
}

interface PreviewSample {
  container: string;
  index: number;
  prevId: string;
  nextId: string;
}

async function sampleSeamDrag(options: {
  dashboard: Page;
  source: Locator;
  groupBHeader: Locator;
  listSelector: string;
  panelPrefix: string;
  sourceTitle: string;
  tabGap: number;
  holdMs?: number;
}) {
  const { dashboard, source, groupBHeader, listSelector, panelPrefix, sourceTitle, tabGap, holdMs = 250 } = options;
  const [srcBox, groupBBox, groupBId] = await Promise.all([
    waitForStableBox(source),
    waitForStableBox(groupBHeader),
    groupBHeader.evaluate((el) => el.closest('[data-root-item-id]')?.getAttribute('data-root-item-id') ?? ''),
  ]);

  const baselineListHeight = await dashboard.evaluate((selector) => {
    const list = document.querySelector(selector) as HTMLElement | null;
    return list ? list.getBoundingClientRect().height : 0;
  }, listSelector);

  await dashboard.evaluate(({ selector, panelSelector, title }) => {
    const w = window as unknown as Record<string, unknown>;
    w.__maxListHeight = 0;
    w.__stopHeightSample = false;
    w.__previewSamples = [];
    const sample = () => {
      if (w.__stopHeightSample) return;
      const list = document.querySelector(selector) as HTMLElement | null;
      if (list) {
        const h = list.getBoundingClientRect().height;
        const prev = w.__maxListHeight as number;
        if (h > prev) w.__maxListHeight = h;
      }
      const panel = document.querySelector(panelSelector) as HTMLElement | null;
      const span = panel
        ? Array.from(panel.querySelectorAll('span')).find((el) => (el.textContent ?? '').trim() === title)
        : null;
      const active = span?.closest<HTMLElement>('[data-tab-id]') ?? null;
      if (panel && active) {
        const island = active.closest<HTMLElement>('[data-island-id]');
        const rootRow = active.closest<HTMLElement>('[data-root-item-id]');
        const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
          (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
        );
        const rootIndex = rootRow ? rows.indexOf(rootRow) : -1;
        (w.__previewSamples as PreviewSample[]).push({
          container: island ? (island.dataset.islandId ?? '') : 'root',
          index: island
            ? Array.from(island.querySelectorAll<HTMLElement>('[data-tab-id]')).sort(
                (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top
              ).indexOf(active)
            : rootIndex,
          prevId: rootIndex > 0 ? (rows[rootIndex - 1].dataset.rootItemId ?? '') : '',
          nextId: rootIndex >= 0 && rootIndex < rows.length - 1 ? (rows[rootIndex + 1].dataset.rootItemId ?? '') : '',
        });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, { selector: listSelector, panelSelector: panelPrefix, title: sourceTitle });

  const seamX = groupBBox.x + groupBBox.width / 2;
  const seamY = groupBBox.y - Math.max(tabGap / 2, 1);

  await dashboard.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2);
  await dashboard.mouse.down();
  await dashboard.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2 + 12, { steps: 4 });
  await dashboard.mouse.move(seamX, seamY, { steps: 14 });
  await dashboard.waitForTimeout(60);
  await dashboard.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__previewSamples = [];
  });
  await dashboard.waitForTimeout(holdMs);
  await dashboard.mouse.up();

  const samples = await dashboard.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__stopHeightSample = true;
    return {
      maxListHeight: w.__maxListHeight as number,
      previewSamples: (w.__previewSamples as PreviewSample[]) ?? [],
    };
  });

  return {
    baselineListHeight,
    maxListHeight: samples.maxListHeight,
    previewSamples: samples.previewSamples,
    groupBBox,
    groupBId,
  };
}

function expectSeamPreview(sampled: { previewSamples: PreviewSample[]; groupBId: string }): void {
  expect(sampled.previewSamples.length).toBeGreaterThan(0);
  for (const sample of sampled.previewSamples) {
    expect(sample).toEqual(sampled.previewSamples[0]);
    expect(sample.container).toBe('root');
    expect(sample.nextId).toBe(sampled.groupBId);
    expect(sample.prevId).not.toBe('');
    expect(sample.prevId).not.toBe(sampled.groupBId);
  }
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
  }
) {
  const { prefix, tabGap, groupTabGap, tabDensity } = options;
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
  await waitForPreviewCleared(dashboard);

  const sampled = await sampleSeamDrag({
    dashboard,
    source: cardForTitle(dashboard, src2Title),
    groupBHeader: groupHeaderForTitle(dashboard, groupBTitle),
    listSelector: '#live-dropzone div.relative.shrink-0',
    panelPrefix: '#live-dropzone',
    sourceTitle: src2Title,
    tabGap,
  });

  const allowedHeightDelta = Math.max(0, tabGap - (groupTabGap ?? DEFAULT_GROUP_TAB_GAP)) + 4;
  expect(sampled.maxListHeight - sampled.baselineListHeight).toBeLessThanOrEqual(allowedHeightDelta);

  expectSeamPreview(sampled);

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

interface BoxRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

async function twoFrames(dashboard: Page): Promise<void> {
  await dashboard.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
}

/** Wait until the drag preview is gone so the next drag measures the settled list. */
// A drop is only really finished once the dnd-kit DragOverlay has also left the DOM:
// the overlay stays mounted (portaled into <body>) for the drop animation, and a drag
// started during that window is swallowed, leaving no preview behind.
async function waitForPreviewCleared(dashboard: Page): Promise<void> {
  await expect.poll(async () => dashboard.evaluate(() => {
    const overlayStillAnimating = Array.from(document.body.children).some(
      (el) => el instanceof HTMLElement && el.id !== 'root' && el.style.zIndex !== ''
    );
    if (overlayStillAnimating) return false;
    for (const panelId of ['live-dropzone', 'vault-dropzone']) {
      const panelEl = document.getElementById(panelId);
      if (!panelEl) continue;
      const items = Array.from(panelEl.querySelectorAll<HTMLElement>('[data-tab-id], [data-island-id]'));
      for (const el of items) {
        const inlineOpacity = Number(el.style.opacity);
        if (Number.isFinite(inlineOpacity) && inlineOpacity < 1) return false;
      }
    }
    return true;
  }), { timeout: 10_000 }).toBe(true);
}

async function rowRects(
  dashboard: Page,
  panel: 'live' | 'vault'
): Promise<Array<BoxRect & { id: string; tabs: Array<BoxRect & { id: string }> }>> {
  return dashboard.evaluate((panelName) => {
    const panelEl = document.getElementById(panelName === 'live' ? 'live-dropzone' : 'vault-dropzone');
    if (!panelEl) return [];
    const rows = Array.from(panelEl.querySelectorAll<HTMLElement>('[data-root-item-id]'));
    return rows.map((row) => {
      const visual = row.firstElementChild as HTMLElement | null;
      const r = visual?.getBoundingClientRect();
      const tabs = visual
        ? Array.from(visual.querySelectorAll<HTMLElement>('[data-tab-id]')).map((tabEl) => {
            const tr = tabEl.getBoundingClientRect();
            return { id: tabEl.getAttribute('data-tab-id') ?? '', top: tr.top, bottom: tr.bottom, left: tr.left, right: tr.right, width: tr.width, height: tr.height };
          })
        : [];
      return {
        id: row.getAttribute('data-root-item-id') ?? '',
        top: r?.top ?? 0,
        bottom: r?.bottom ?? 0,
        left: r?.left ?? 0,
        right: r?.right ?? 0,
        width: r?.width ?? 0,
        height: r?.height ?? 0,
        tabs,
      };
    }).sort((a, b) => a.top - b.top);
  }, panel);
}

async function rootOrder(dashboard: Page, panel: 'live' | 'vault'): Promise<string[]> {
  return (await rowRects(dashboard, panel)).map((row) => row.id);
}

async function rowRectByTitle(dashboard: Page, panel: 'live' | 'vault', title: string): Promise<BoxRect> {
  const box = await dashboard.evaluate(({ panelName, wantedTitle }) => {
    const panelEl = document.getElementById(panelName === 'live' ? 'live-dropzone' : 'vault-dropzone');
    if (!panelEl) return null;
    const rows = Array.from(panelEl.querySelectorAll<HTMLElement>('[data-root-item-id]'));
    const matches = (row: HTMLElement) =>
      Array.from(row.querySelectorAll<HTMLElement>('span[title="Double-click to rename"]')).some((s) => (s.textContent ?? '').trim().startsWith(wantedTitle)) ||
      Array.from(row.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === wantedTitle);
    const visual = rows.find(matches)?.firstElementChild as HTMLElement | null | undefined;
    if (!visual) return null;
    const r = visual.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
  }, { panelName: panel, wantedTitle: title });
  if (!box) throw new Error(`Missing ${panel} row for "${title}"`);
  return box;
}

async function tabRectByTitle(dashboard: Page, panel: 'live' | 'vault', title: string): Promise<BoxRect> {
  const box = await dashboard.evaluate(({ panelName, wantedTitle }) => {
    const panelEl = document.getElementById(panelName === 'live' ? 'live-dropzone' : 'vault-dropzone');
    if (!panelEl) return null;
    const tabs = Array.from(panelEl.querySelectorAll<HTMLElement>('[data-tab-id]'));
    const match = tabs.find((el) => Array.from(el.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === wantedTitle));
    if (!match) return null;
    const r = match.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
  }, { panelName: panel, wantedTitle: title });
  if (!box) throw new Error(`Missing ${panel} tab for "${title}"`);
  return box;
}

async function panelCenterX(dashboard: Page, panel: 'live' | 'vault'): Promise<number> {
  const x = await dashboard.evaluate((panelName) => {
    const el = document.getElementById(panelName === 'live' ? 'live-dropzone' : 'vault-dropzone');
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return rect.left + rect.width / 2;
  }, panel);
  if (x === null) throw new Error(`Missing ${panel} panel`);
  return x;
}

async function dragWithinPanel(
  dashboard: Page,
  sourceBox: { x: number; y: number; width: number; height: number },
  targetX: number,
  targetY: number
): Promise<void> {
  const sourceX = sourceBox.x + sourceBox.width / 2;
  const sourceY = sourceBox.y + sourceBox.height / 2;
  await dashboard.mouse.move(sourceX, sourceY);
  await dashboard.mouse.down();
  await dashboard.mouse.move(sourceX + 12, sourceY, { steps: 4 });
  await dashboard.mouse.move(targetX, targetY, { steps: 12 });
  await twoFrames(dashboard);
}

async function dragAcrossPanels(
  dashboard: Page,
  sourceBox: { x: number; y: number; width: number; height: number },
  targetX: number,
  targetY: number
): Promise<void> {
  const sourceX = sourceBox.x + sourceBox.width / 2;
  const sourceY = sourceBox.y + sourceBox.height / 2;
  await dashboard.mouse.move(sourceX, sourceY);
  await dashboard.mouse.down();
  await dashboard.mouse.move(sourceX + 12, sourceY, { steps: 4 });
  // Reach the target height while still over the source panel, then cross the
  // divider at that height so the first destination target matches the row.
  await dashboard.mouse.move(sourceX, targetY, { steps: 6 });
  await dashboard.mouse.move(targetX, targetY, { steps: 12 });
  await twoFrames(dashboard);
}

async function activePlacement(dashboard: Page, panel: 'live' | 'vault', activeId: string) {
  return dashboard.evaluate(({ panelName, id }) => {
    const panelEl = document.getElementById(panelName === 'live' ? 'live-dropzone' : 'vault-dropzone');
    if (!panelEl) return null;
    const rows = Array.from(panelEl.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
      (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
    );
    const rootIds = rows.map((row) => row.getAttribute('data-root-item-id') ?? '');
    const activeEl = panelEl.querySelector<HTMLElement>(`[data-tab-id="${id}"]`);
    const islandFromTab = activeEl?.closest<HTMLElement>('[data-island-id]');
    const islandById = panelEl.querySelector<HTMLElement>(`[data-island-id="${id}"]`);
    if (!activeEl && !islandById) {
      return { panel: '', container: 'missing', index: -1, rootOrder: rootIds, tabCount: 0, inPanel: false };
    }
    if (activeEl && islandFromTab) {
      const tabs = Array.from(islandFromTab.querySelectorAll<HTMLElement>('[data-tab-id]'));
      const activeRow = islandFromTab.closest<HTMLElement>('[data-root-item-id]');
      return {
        panel: panelName,
        container: islandFromTab.getAttribute('data-island-id') ?? '',
        index: tabs.indexOf(activeEl),
        rootOrder: rootIds,
        rootIndex: activeRow ? rows.indexOf(activeRow) : -1,
        tabCount: tabs.length,
        inPanel: true,
      };
    }
    if (islandById) {
      const activeRow = islandById.closest<HTMLElement>('[data-root-item-id]');
      return {
        panel: panelName,
        container: 'root',
        index: activeRow ? rows.indexOf(activeRow) : -1,
        rootOrder: rootIds,
        rootIndex: activeRow ? rows.indexOf(activeRow) : -1,
        tabCount: islandById.querySelectorAll('[data-tab-id]').length,
        inPanel: true,
      };
    }
    const activeRow = activeEl?.closest<HTMLElement>('[data-root-item-id]');
    return {
      panel: panelName,
      container: 'root',
      index: activeRow ? rows.indexOf(activeRow) : -1,
      rootOrder: rootIds,
      rootIndex: activeRow ? rows.indexOf(activeRow) : -1,
      tabCount: 0,
      inPanel: true,
    };
  }, { panelName: panel, id: activeId });
}

const CORE_FORMAT_VARIANTS: Array<{ name: string; settings: Record<string, unknown> }> = [
  { name: 'gap0-minified', settings: { tabGap: 0, groupTabGap: 0, tabDensity: 'minified' } },
  { name: 'gap0-compact', settings: { tabGap: 0, tabDensity: 'compact' } },
];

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

    const targetBBox = await cardForTitle(dashboard, 'E2E Group Order B').boundingBox();
    if (!targetBBox) throw new Error('Missing target tab box');
    await dragTo(
      dashboard,
      cardForTitle(dashboard, 'E2E Group Order A'),
      { x: targetBBox.x + targetBBox.width / 2, y: targetBBox.y + targetBBox.height * 0.75 }
    );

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

    const liveBottom = dashboard.locator('#live-bottom');
    await liveBottom.scrollIntoViewIfNeeded();
    await dragTo(
      dashboard,
      cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E Vault Return Drag'),
      liveBottom
    );

    const restoredTab = await waitForTab(serviceWorker, (tab) =>
      tab.url === dragUrl && (dragTab.id === undefined || tab.id !== dragTab.id),
    'restored vault tab not found');
    const groupedTab = await chromeTabByTitle(serviceWorker, 'E2E Vault Return Existing');
    expect(restoredTab.index ?? 0).toBeGreaterThan(groupedTab.index ?? 0);
    expect(restoredTab.groupId).toBe(-1);
    await expect.poll(async () => {
      const local = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      return local?.some((item) => item.title === 'E2E Vault Return Drag') ?? false;
    }, { timeout: 10_000 }).toBe(false);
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

  test('68 drags a tab from Group A into the seam between Group A and Group B without hijacking drops into Group B', async ({ context, serviceWorker, dashboard }) => {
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
    await dashboard.waitForTimeout(350);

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

    const sampled = await sampleSeamDrag({
      dashboard,
      source: cardForTitle(dashboard, 'E2E Collapsed C1'),
      groupBHeader: groupHeaderForTitle(dashboard, 'E2E Collapsed Group B'),
      listSelector: '#live-dropzone div.relative.shrink-0',
      panelPrefix: '#live-dropzone',
      sourceTitle: 'E2E Collapsed C1',
      tabGap: 8,
    });
    expectSeamPreview(sampled);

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
      sourceTitle: 'E2E Upward B1',
      tabGap: 8,
    });
    expectSeamPreview(sampled);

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
      sourceTitle: 'E2E Vault A2',
      tabGap: 16,
    });
    expectSeamPreview(sampled);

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

      const targetX = to.x + to.width / 2;
      const targetY = to.y + to.height + 1;
      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await dashboard.mouse.down();
      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 });
      await dashboard.mouse.move(targetX, targetY, { steps: 12 });
      await dashboard.waitForTimeout(200);
      for (let i = 0; i < 8; i += 1) {
        await dashboard.mouse.move(targetX, targetY + (i % 2 === 0 ? 2 : -2));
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

      const targetX = to.x + to.width / 2;
      const targetY = to.y + to.height * 0.75;
      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await dashboard.mouse.down();
      await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 });
      await dashboard.mouse.move(targetX, targetY, { steps: 12 });
      await dashboard.waitForTimeout(150);
      for (let i = 0; i < 8; i += 1) {
        await dashboard.mouse.move(targetX, targetY + (i % 2 === 0 ? 3 : -3));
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

    const targetX = to.x + to.width / 2;
    const targetY = to.y + to.height * 0.75;
    await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 });
    await dashboard.mouse.move(targetX, targetY, { steps: 12 });
    await dashboard.waitForTimeout(150);
    for (let i = 0; i < 8; i += 1) {
      await dashboard.mouse.move(targetX, targetY + (i % 2 === 0 ? 2 : -2));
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
  test('91 dragging a group tab downward exits before the next tab on every frame', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    const g1Title = 'E2E Frame Exit G1';
    const g2Title = 'E2E Frame Exit G2';
    const vTitle = 'E2E Frame Exit V';
    for (const title of [g1Title, g2Title, vTitle]) await createTabPage(context, title);
    for (const title of [g1Title, g2Title, vTitle]) await waitForTitle(dashboard, title);

    const g1 = await chromeTabByTitle(serviceWorker, g1Title);
    const g2 = await chromeTabByTitle(serviceWorker, g2Title);
    const vTab = await chromeTabByTitle(serviceWorker, vTitle);
    if (g1.id === undefined || g2.id === undefined || vTab.id === undefined) throw new Error('Missing tab ids');
    const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id], 'E2E Frame Exit Group');
    await waitForTitle(dashboard, 'E2E Frame Exit Group');

    const layout = await dashboard.evaluate(({ g1Title: t1, g2Title: t2, vTitle: tv }) => {
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const rowTitle = (row: HTMLElement, title: string) => Array.from(row.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === title);
      const groupRow = rows.find((row) => rowTitle(row, t1));
      const vRow = rows.find((row) => rowTitle(row, tv));
      if (!groupRow || !vRow) return null;
      const groupVisual = groupRow.firstElementChild as HTMLElement;
      const vVisual = vRow.firstElementChild as HTMLElement;
      const tabEl = (title: string) => Array.from(groupVisual.querySelectorAll<HTMLElement>('[data-tab-id]')).find((el) =>
        Array.from(el.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === title)
      );
      const g2El = tabEl(t2);
      const groupRect = groupVisual.getBoundingClientRect();
      const vRect = vVisual.getBoundingClientRect();
      const g2Rect = g2El?.getBoundingClientRect();
      const list = document.querySelector('#live-dropzone div.relative.shrink-0') as HTMLElement | null;
      if (!g2Rect || !list) return null;
      return {
        groupId: groupRow.dataset.rootItemId ?? '',
        groupRowIndex: rows.indexOf(groupRow),
        vRowIndex: rows.indexOf(vRow),
        rowIds: rows.map((row) => row.dataset.rootItemId ?? ''),
        rowTops: rows.map((row) => row.firstElementChild?.getBoundingClientRect().top ?? 0),
        listHeight: list.getBoundingClientRect().height,
        groupRect: { top: groupRect.top, bottom: groupRect.bottom, left: groupRect.left, width: groupRect.width },
        vRect: { top: vRect.top, bottom: vRect.bottom, height: vRect.height },
        g2Rect: { top: g2Rect.top, bottom: g2Rect.bottom, height: g2Rect.height },
      };
    }, { g1Title, g2Title, vTitle });
    if (!layout) throw new Error('Missing frame-exit layout');

    const x = layout.groupRect.left + layout.groupRect.width / 2;
    const startY = layout.g2Rect.top + layout.g2Rect.height / 2;
    const vMid = (layout.vRect.top + layout.vRect.bottom) / 2;
    const endY = layout.vRect.top + layout.vRect.height * 0.75;

    await dashboard.mouse.move(x, startY);
    await dashboard.mouse.down();
    await dashboard.mouse.move(x, startY + 12, { steps: 4 });

    const activeId = `live-tab-${g2.id}`;
    const samples: Array<{ pointerY: number; container: string; index: number; vMidY: number; rowCount: number; maxOverlap: number }> = [];
    const ys: number[] = [];
    for (let y = startY + 12; y <= endY + 0.5; y += 4) ys.push(Math.min(y, endY));
    if (ys[ys.length - 1] !== endY) ys.push(endY);

    for (const y of ys) {
      await dashboard.mouse.move(x, y);
      await dashboard.evaluate(() => new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }));
      const sample = await dashboard.evaluate(({ activeId: aid, vTitle: tv }) => {
        const panel = document.getElementById('live-dropzone') as HTMLElement | null;
        if (!panel) return null;
        const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
          (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
        );
        const rowRects = rows.map((row) => (row.firstElementChild as HTMLElement).getBoundingClientRect());
        let maxOverlap = 0;
        for (let i = 1; i < rowRects.length; i += 1) {
          maxOverlap = Math.max(maxOverlap, rowRects[i - 1].bottom - rowRects[i].top);
        }
        const vRow = rows.find((row) => Array.from(row.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === tv));
        const vRect = vRow?.firstElementChild?.getBoundingClientRect();
        const activeEl = panel.querySelector<HTMLElement>(`[data-tab-id="${aid}"]`);
        if (!activeEl) return null;
        const island = activeEl.closest<HTMLElement>('[data-island-id]');
        const rootRow = activeEl.closest<HTMLElement>('[data-root-item-id]');
        const rootIndex = rootRow ? rows.indexOf(rootRow) : -1;
        return {
          container: island ? (island.dataset.islandId ?? '') : 'root',
          index: island
            ? Array.from(island.querySelectorAll<HTMLElement>('[data-tab-id]')).sort(
                (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top
              ).indexOf(activeEl)
            : rootIndex,
          vMidY: vRect ? vRect.top + vRect.height / 2 : -1,
          rowCount: rows.length,
          maxOverlap,
        };
      }, { activeId, vTitle });
      if (!sample) throw new Error('Missing frame-exit preview sample');
      samples.push({ pointerY: y, ...sample });
    }

    let beforeNextCount = 0;
    let afterNextCount = 0;
    let previousOrdinal = -1;
    for (const sample of samples) {
      expect(sample.container).not.toBe('');
      expect([layout.rowIds.length, layout.rowIds.length + 1]).toContain(sample.rowCount);
      expect(sample.maxOverlap).toBeLessThanOrEqual(1);
      expect(sample.vMidY).toBeGreaterThan(0);
      let ordinal: number;
      if (sample.container === layout.groupId) {
        ordinal = sample.index;
      } else {
        expect(sample.container).toBe('root');
        if (sample.index === layout.vRowIndex) ordinal = 2;
        else if (sample.index === layout.vRowIndex + 1) ordinal = 3;
        else throw new Error(`Unexpected preview root index ${sample.index}`);
      }
      expect(ordinal).toBeGreaterThanOrEqual(previousOrdinal);
      previousOrdinal = ordinal;
      if (ordinal === 2) {
        beforeNextCount += 1;
        expect(sample.pointerY).toBeLessThanOrEqual(sample.vMidY + 1);
      }
      if (ordinal === 3) {
        afterNextCount += 1;
        expect(sample.pointerY).toBeGreaterThanOrEqual(sample.vMidY - 1);
      }
    }
    expect(beforeNextCount).toBeGreaterThan(0);
    expect(afterNextCount).toBeGreaterThan(0);
    expect(samples[samples.length - 1].container).toBe('root');
    expect(samples[samples.length - 1].index).toBe(layout.vRowIndex + 1);

    await dashboard.mouse.up();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === g2.id)?.groupId;
    }, { timeout: 10_000 }).toBe(-1);

    const finalTabs = await getChromeTabs(serviceWorker);
    const finalG1 = finalTabs.find((tab) => tab.id === g1.id);
    const finalG2 = finalTabs.find((tab) => tab.id === g2.id);
    const finalV = finalTabs.find((tab) => tab.id === vTab.id);
    if (!finalG1 || !finalG2 || !finalV) throw new Error('Missing final tabs');
    expect(finalG1.groupId).toBe(groupId);
    expect(finalG2.groupId).toBe(-1);
    expect(finalV.groupId).toBe(-1);
    expect(finalV.index ?? 0).toBeLessThan(finalG2.index ?? 0);
    const [g1Box, vBox, g2Box] = await Promise.all([
      waitForStableBox(cardForTitle(dashboard, g1Title)),
      waitForStableBox(cardForTitle(dashboard, vTitle)),
      waitForStableBox(cardForTitle(dashboard, g2Title)),
    ]);
    expect(g1Box.y).toBeLessThan(vBox.y);
    expect(vBox.y).toBeLessThan(g2Box.y);
  });

  test('92 root tab enters an expanded group one pixel inside its bottom border', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    const g1Title = 'E2E Border Enter G1';
    const g2Title = 'E2E Border Enter G2';
    const uTitle = 'E2E Border Enter U';
    for (const title of [g1Title, g2Title, uTitle]) await createTabPage(context, title);
    for (const title of [g1Title, g2Title, uTitle]) await waitForTitle(dashboard, title);

    const g1 = await chromeTabByTitle(serviceWorker, g1Title);
    const g2 = await chromeTabByTitle(serviceWorker, g2Title);
    const uTab = await chromeTabByTitle(serviceWorker, uTitle);
    if (g1.id === undefined || g2.id === undefined || uTab.id === undefined) throw new Error('Missing tab ids');
    const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id], 'E2E Border Enter Group');
    await waitForTitle(dashboard, 'E2E Border Enter Group');

    const layout = await dashboard.evaluate(({ g1Title: t1, uTitle: tu }) => {
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const rowTitle = (row: HTMLElement, title: string) => Array.from(row.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === title);
      const groupRow = rows.find((row) => rowTitle(row, t1));
      const uRow = rows.find((row) => rowTitle(row, tu));
      if (!groupRow || !uRow) return null;
      const groupVisual = groupRow.firstElementChild as HTMLElement;
      const uVisual = uRow.firstElementChild as HTMLElement;
      const gr = groupVisual.getBoundingClientRect();
      const ur = uVisual.getBoundingClientRect();
      const list = document.querySelector('#live-dropzone div.relative.shrink-0') as HTMLElement | null;
      return {
        groupId: groupRow.dataset.rootItemId ?? '',
        groupRect: { top: gr.top, bottom: gr.bottom, left: gr.left, width: gr.width },
        uRect: { top: ur.top, bottom: ur.bottom, height: ur.height },
        rowTops: rows.map((row) => row.firstElementChild?.getBoundingClientRect().top ?? 0),
        listHeight: list?.getBoundingClientRect().height ?? 0,
      };
    }, { g1Title, uTitle });
    if (!layout) throw new Error('Missing border-enter layout');

    const x = layout.groupRect.left + layout.groupRect.width / 2;
    const startY = layout.uRect.top + layout.uRect.height / 2;
    const targetY = layout.groupRect.bottom - 1;
    await dashboard.mouse.move(x, startY);
    await dashboard.mouse.down();
    await dashboard.mouse.move(x, startY - 12, { steps: 4 });
    await dashboard.mouse.move(x, targetY, { steps: 14 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));

    const uActiveId = `live-tab-${uTab.id}`;
    const during = await dashboard.evaluate(({ activeId: aid }) => {
      const panel = document.getElementById('live-dropzone') as HTMLElement | null;
      if (!panel) return null;
      const active = panel.querySelector<HTMLElement>(`[data-tab-id="${aid}"]`);
      if (!active) return null;
      const island = active.closest<HTMLElement>('[data-island-id]');
      const tabs = island
        ? Array.from(island.querySelectorAll<HTMLElement>('[data-tab-id]')).sort(
            (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top
          )
        : [];
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      const rects = rows.map((row) => (row.firstElementChild as HTMLElement).getBoundingClientRect());
      let maxOverlap = 0;
      for (let i = 1; i < rects.length; i += 1) maxOverlap = Math.max(maxOverlap, rects[i - 1].bottom - rects[i].top);
      return {
        container: island ? (island.dataset.islandId ?? '') : 'root',
        index: island ? tabs.indexOf(active) : rows.findIndex((row) => row.contains(active)),
        tabCount: tabs.length,
        maxOverlap,
      };
    }, { activeId: uActiveId });
    if (!during) throw new Error('Missing border-enter preview');
    expect(during.container).toBe(layout.groupId);
    expect(during.index).toBe(2);
    expect(during.tabCount).toBe(3);
    expect(during.maxOverlap).toBeLessThanOrEqual(1);

    await dashboard.mouse.up();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === uTab.id)?.groupId;
    }, { timeout: 10_000 }).toBe(groupId);

    const groupRoot = groupHeaderForTitle(dashboard, 'E2E Border Enter Group').locator('xpath=ancestor::div[@data-index][1]');
    await expect(groupRoot.getByText(uTitle, { exact: true })).toBeVisible({ timeout: 10_000 });
    const [g1Box, g2Box, uBox] = await Promise.all([
      waitForStableBox(cardForTitle(dashboard, g1Title)),
      waitForStableBox(cardForTitle(dashboard, g2Title)),
      waitForStableBox(cardForTitle(dashboard, uTitle)),
    ]);
    expect(g1Box.y).toBeLessThan(g2Box.y);
    expect(g2Box.y).toBeLessThan(uBox.y);
  });

  test('93 1px pointer sweep over group and root rows stays monotonic with minified density and zero gaps', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, {
      tabGap: 0,
      groupTabGap: 0,
      tabDensity: 'minified',
    });
    const g1Title = 'E2E Sweep G1';
    const g2Title = 'E2E Sweep G2';
    const uTitle = 'E2E Sweep U';
    const vTitle = 'E2E Sweep V';
    for (const title of [g1Title, g2Title, uTitle, vTitle]) await createTabPage(context, title);
    for (const title of [g1Title, g2Title, uTitle, vTitle]) await waitForTitle(dashboard, title);

    const g1 = await chromeTabByTitle(serviceWorker, g1Title);
    const g2 = await chromeTabByTitle(serviceWorker, g2Title);
    const uTab = await chromeTabByTitle(serviceWorker, uTitle);
    const vTab = await chromeTabByTitle(serviceWorker, vTitle);
    if (g1.id === undefined || g2.id === undefined || uTab.id === undefined || vTab.id === undefined) throw new Error('Missing tab ids');
    const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id], 'E2E Sweep Group');
    await waitForTitle(dashboard, 'E2E Sweep Group');

    const activeId = `live-tab-${g1.id}`;
    const meta = await dashboard.evaluate((aid) => {
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const list = document.querySelector('#live-dropzone div.relative.shrink-0') as HTMLElement | null;
      const parsed = rows.map((row) => {
        const visual = row.firstElementChild as HTMLElement;
        const rect = visual.getBoundingClientRect();
        const tabEls = Array.from(visual.querySelectorAll<HTMLElement>('[data-tab-id]'));
        return {
          id: row.dataset.rootItemId ?? '',
          isIsland: visual.hasAttribute('data-island-id'),
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          tabIds: tabEls.map((el) => el.getAttribute('data-tab-id') ?? ''),
          tabTops: tabEls.map((el) => el.getBoundingClientRect().top),
        };
      });
      const hasActive = parsed.some((row) => row.tabIds.includes(aid));
      if (parsed.length === 0 || !hasActive || !list) return null;
      const first = parsed[0];
      const last = parsed[parsed.length - 1];
      return {
        rows: parsed,
        x: (first.left + first.right) / 2,
        firstTop: first.top,
        lastBottom: last.bottom,
        listHeight: list.getBoundingClientRect().height,
      };
    }, activeId);
    if (!meta) throw new Error('Missing sweep layout');

    const g1Card = dashboard.locator(`#live-dropzone [data-tab-id="${activeId}"]`);
    const g1Box = await waitForStableBox(g1Card);
    await dashboard.mouse.move(g1Box.x + g1Box.width / 2, g1Box.y + g1Box.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(g1Box.x + g1Box.width / 2 + 12, g1Box.y + g1Box.height / 2, { steps: 4 });
    await dashboard.waitForTimeout(80);

    const startY = meta.firstTop + 1;
    const endY = meta.lastBottom - 1;
    const pageSamples = await dashboard.evaluate(async ({ x, startY: sy, endY: ey, activeId: aid }) => {
      const waitFrames = () => new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      const out: Array<{ y: number; container: string; index: number; ordinal: number }> = [];
      for (let y = sy; y <= ey; y += 1) {
        document.body.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
        await waitFrames();
        const panel = document.getElementById('live-dropzone') as HTMLElement | null;
        if (!panel) continue;
        const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
          (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
        );
        let ordinal = -1;
        let container = '';
        let index = -1;
        let seen = 0;
        for (let ri = 0; ri < rows.length; ri += 1) {
          const row = rows[ri];
          const visual = row.firstElementChild as HTMLElement;
          if (visual.hasAttribute('data-island-id')) {
            const tabs = Array.from(visual.querySelectorAll<HTMLElement>('[data-tab-id]')).sort(
              (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top
            );
            for (let ti = 0; ti < tabs.length; ti += 1) {
              const tabId = tabs[ti].getAttribute('data-tab-id') ?? '';
              if (tabId === aid) {
                ordinal = seen;
                container = row.dataset.rootItemId ?? visual.getAttribute('data-island-id') ?? '';
                index = ti;
              } else {
                seen += 1;
              }
            }
          } else {
            const id = visual.getAttribute('data-tab-id') ?? row.dataset.rootItemId ?? '';
            if (id === aid) {
              ordinal = seen;
              container = 'root';
              index = ri;
            } else {
              seen += 1;
            }
          }
        }
        out.push({ y, container, index, ordinal });
      }
      return out;
    }, { x: meta.x, startY, endY, activeId });

    const flatItemCount = meta.rows.reduce((acc, row) => acc + (row.isIsland ? row.tabIds.length : 1), 0) - 1;
    expect(flatItemCount).toBeGreaterThan(2);

    let previous = -1;
    let previousSample: { y: number; container: string; index: number; ordinal: number } | null = null;
    const containers = new Set<string>();
    for (const sample of pageSamples) {
      expect(sample.container).not.toBe('');
      containers.add(sample.container);
      if (sample.ordinal < previous) {
        throw new Error(`Non-monotonic preview: prev=${JSON.stringify(previousSample)} cur=${JSON.stringify(sample)}`);
      }
      expect(sample.ordinal).toBeGreaterThanOrEqual(0);
      previous = sample.ordinal;
      previousSample = sample;
    }
    expect(pageSamples[0].container).toBe('root');
    expect(pageSamples[0].index).toBe(0);
    const lastSample = pageSamples[pageSamples.length - 1];
    expect(lastSample.container).toBe('root');
    expect(lastSample.index).toBe(meta.rows.length);
    expect(previous).toBe(flatItemCount);
    expect(containers.has('root')).toBe(true);
    expect([...containers].some((container) => container !== 'root')).toBe(true);

    await dashboard.mouse.move(meta.x, endY);
    await dashboard.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await dashboard.mouse.up();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === g1.id)?.groupId;
    }, { timeout: 10_000 }).toBe(-1);

    const finalTabs = await getChromeTabs(serviceWorker);
    const finalG1 = finalTabs.find((tab) => tab.id === g1.id);
    const finalG2 = finalTabs.find((tab) => tab.id === g2.id);
    const finalU = finalTabs.find((tab) => tab.id === uTab.id);
    const finalV = finalTabs.find((tab) => tab.id === vTab.id);
    if (!finalG1 || !finalG2 || !finalU || !finalV) throw new Error('Missing final tabs');
    expect(finalG1.groupId).toBe(-1);
    expect(finalG2.groupId).toBe(groupId);
    expect(finalU.groupId).toBe(-1);
    expect(finalV.groupId).toBe(-1);
    expect(finalG1.index ?? 0).toBeGreaterThan(finalV.index ?? 0);
  });

  test('94 pointer drags suppress sibling sortable transforms and keep layout stable', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    const g1Title = 'E2E Stable Transform G1';
    const g2Title = 'E2E Stable Transform G2';
    const aTitle = 'E2E Stable Transform A';
    const bTitle = 'E2E Stable Transform B';
    const cTitle = 'E2E Stable Transform C';
    for (const title of [g1Title, g2Title, aTitle, bTitle, cTitle]) await createTabPage(context, title);
    for (const title of [g1Title, g2Title, aTitle, bTitle, cTitle]) await waitForTitle(dashboard, title);

    const g1 = await chromeTabByTitle(serviceWorker, g1Title);
    const g2 = await chromeTabByTitle(serviceWorker, g2Title);
    const aTab = await chromeTabByTitle(serviceWorker, aTitle);
    const bTab = await chromeTabByTitle(serviceWorker, bTitle);
    const cTab = await chromeTabByTitle(serviceWorker, cTitle);
    if (g1.id === undefined || g2.id === undefined || aTab.id === undefined || bTab.id === undefined || cTab.id === undefined) {
      throw new Error('Missing tab ids');
    }
    await groupRealTabs(serviceWorker, [g1.id, g2.id], 'E2E Stable Transform Group');
    await waitForTitle(dashboard, 'E2E Stable Transform Group');

    const readLayout = () => dashboard.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const list = document.querySelector('#live-dropzone div.relative.shrink-0') as HTMLElement | null;
      const tabs = Array.from(document.querySelectorAll('#live-dropzone [data-tab-id]')) as HTMLElement[];
      const islands = Array.from(document.querySelectorAll('#live-dropzone [data-island-id]')) as HTMLElement[];
      return {
        listHeight: list?.getBoundingClientRect().height ?? 0,
        rowBoxes: rows.map((row) => {
          const r = row.firstElementChild?.getBoundingClientRect();
          return { top: r?.top ?? 0, height: r?.height ?? 0 };
        }),
        tabBoxes: tabs.map((tab) => {
          const r = tab.getBoundingClientRect();
          return { id: tab.dataset.tabId ?? '', top: r.top, left: r.left, height: r.height };
        }),
        tabTransforms: tabs.map((tab) => getComputedStyle(tab).transform),
        islandTransforms: islands.map((island) => getComputedStyle(island).transform),
      };
    });

    const baseline = await readLayout();
    expect(baseline.tabTransforms.every((transform) => transform === 'none')).toBe(true);
    expect(baseline.islandTransforms.every((transform) => transform === 'none')).toBe(true);

    const aCard = dashboard.locator(`#live-dropzone [data-tab-id="live-tab-${aTab.id}"]`);
    const cCard = dashboard.locator(`#live-dropzone [data-tab-id="live-tab-${cTab.id}"]`);
    const [aBox, cBox] = await Promise.all([waitForStableBox(aCard), waitForStableBox(cCard)]);
    const targetX = cBox.x + cBox.width / 2;
    const targetY = cBox.y + cBox.height * 0.75;

    await dashboard.mouse.move(aBox.x + aBox.width / 2, aBox.y + aBox.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(aBox.x + aBox.width / 2, aBox.y + aBox.height / 2 + 12, { steps: 4 });
    await dashboard.mouse.move(targetX, targetY, { steps: 12 });

    const aId = `live-tab-${aTab.id}`;
    const bId = `live-tab-${bTab.id}`;
    const cId = `live-tab-${cTab.id}`;
    for (const delta of [0, 2, -2, 2, -2]) {
      await dashboard.mouse.move(targetX, targetY + delta);
      await dashboard.evaluate(() => new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }));
      const during = await readLayout();
      expect(during.tabTransforms.every((transform) => transform === 'none')).toBe(true);
      expect(during.islandTransforms.every((transform) => transform === 'none')).toBe(true);
      const preview = await dashboard.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')).sort(
          (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
        );
        const rects = rows.map((row) => (row.firstElementChild as HTMLElement).getBoundingClientRect());
        let maxOverlap = 0;
        for (let i = 1; i < rects.length; i += 1) maxOverlap = Math.max(maxOverlap, rects[i - 1].bottom - rects[i].top);
        return {
          order: rows.map((row) => row.getAttribute('data-root-item-id') ?? ''),
          maxOverlap,
        };
      });
      expect(preview.maxOverlap).toBeLessThanOrEqual(1);
      expect(preview.order.indexOf(bId)).toBeGreaterThanOrEqual(0);
      expect(preview.order.indexOf(bId)).toBeLessThan(preview.order.indexOf(cId));
      expect(preview.order.indexOf(cId)).toBeLessThan(preview.order.indexOf(aId));
    }
    await dashboard.mouse.up();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const currentA = tabs.find((tab) => tab.id === aTab.id);
      const currentB = tabs.find((tab) => tab.id === bTab.id);
      const currentC = tabs.find((tab) => tab.id === cTab.id);
      if (!currentA || !currentB || !currentC) return false;
      return (currentB.index ?? 0) < (currentC.index ?? 0) && (currentC.index ?? 0) < (currentA.index ?? 0);
    }, { timeout: 10_000 }).toBe(true);
    const afterDrop = await readLayout();
    expect(afterDrop.tabTransforms.every((transform) => transform === 'none')).toBe(true);
    expect(afterDrop.islandTransforms.every((transform) => transform === 'none')).toBe(true);
  });

  test('95 cross-panel drags into the destination end area append at the root end in both directions', async ({ context, serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-indicator-group', 'E2E Indicator Vault Group', [
        makeVaultTab('vault-indicator-tab-1', 'E2E Indicator V1', 'https://vault-indicator-1.test/'),
      ]),
      makeVaultTab('vault-indicator-tab-2', 'E2E Indicator V2', 'https://vault-indicator-2.test/'),
    ], { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Indicator Vault Group').first()).toBeVisible({ timeout: 10_000 });
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Indicator V2', { exact: true })).toBeVisible({ timeout: 10_000 });

    const aTitle = 'E2E Indicator Live A';
    const bTitle = 'E2E Indicator Live B';
    for (const title of [aTitle, bTitle]) await createTabPage(context, title);
    for (const title of [aTitle, bTitle]) await waitForTitle(dashboard, title);
    const aTab = await chromeTabByTitle(serviceWorker, aTitle);
    const bTab = await chromeTabByTitle(serviceWorker, bTitle);
    if (aTab.id === undefined || bTab.id === undefined) throw new Error('Missing live tab ids');

    const vaultMeta = await dashboard.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('#vault-dropzone [data-root-item-id]')) as HTMLElement[];
      const lastRect = rows[rows.length - 1]?.firstElementChild?.getBoundingClientRect();
      const panel = document.querySelector('#vault-dropzone')?.getBoundingClientRect();
      if (!lastRect || !panel) return null;
      return {
        count: rows.length,
        lastBottom: lastRect.bottom,
        centerX: panel.left + panel.width / 2,
        centerY: Math.min(panel.bottom - 4, Math.max(lastRect.bottom + 24, panel.top + 20)),
      };
    });
    if (!vaultMeta) throw new Error('Missing vault layout');

    const liveCard = cardForTitleInPanel(dashboard, '#live-dropzone', aTitle);
    const liveBox = await waitForStableBox(liveCard);
    await dashboard.mouse.move(liveBox.x + liveBox.width / 2, liveBox.y + liveBox.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(liveBox.x + liveBox.width / 2 + 20, liveBox.y + liveBox.height / 2, { steps: 4 });
    await dashboard.mouse.move(vaultMeta.centerX, vaultMeta.centerY, { steps: 16 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));

    const liveActiveId = `live-tab-${aTab.id}`;
    const toVault = await dashboard.evaluate(({ activeId }) => {
      const panel = document.getElementById('vault-dropzone') as HTMLElement | null;
      if (!panel) return null;
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      const activeRow = rows.find((row) => row.querySelector(`[data-tab-id="${activeId}"]`));
      const activeEl = activeRow?.querySelector<HTMLElement>(`[data-tab-id="${activeId}"]`);
      const stillInLive = Boolean(document.querySelector(`#live-dropzone [data-tab-id="${activeId}"]`));
      return {
        panel: activeRow ? 'vault' : '',
        container: activeRow ? 'root' : '',
        index: activeRow ? rows.indexOf(activeRow) : -1,
        isLast: Boolean(activeRow && rows.indexOf(activeRow) === rows.length - 1),
        hasIsland: Boolean(activeEl?.closest('[data-island-id]')),
        stillInLive,
      };
    }, { activeId: liveActiveId });
    expect(toVault?.panel).toBe('vault');
    expect(toVault?.container).toBe('root');
    expect(toVault?.index).toBe(vaultMeta.count);
    expect(toVault?.isLast).toBe(true);
    expect(toVault?.hasIsland).toBe(false);
    expect(toVault?.stillInLive).toBe(false);

    await dashboard.mouse.up();
    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      return items?.[items.length - 1]?.title === aTitle;
    }, { timeout: 10_000 }).toBe(true);
    await expect(cardForTitleInPanel(dashboard, '#vault-dropzone', aTitle)).toBeVisible({ timeout: 10_000 });
    await waitForPreviewCleared(dashboard);

    const liveMeta = await dashboard.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const lastRect = rows[rows.length - 1]?.firstElementChild?.getBoundingClientRect();
      const panel = document.querySelector('#live-dropzone')?.getBoundingClientRect();
      if (!rows[rows.length - 1] || !panel) return null;
      return {
        count: rows.length,
        lastBottom: lastRect?.bottom ?? 0,
        centerX: panel.left + panel.width / 2,
        centerY: Math.min(panel.bottom - 4, Math.max((lastRect?.bottom ?? panel.top) + 24, panel.top + 20)),
      };
    });
    if (!liveMeta) throw new Error('Missing live layout');

    const vaultCard = cardForTitleInPanel(dashboard, '#vault-dropzone', aTitle);
    const vaultBox = await waitForStableBox(vaultCard);
    await dashboard.mouse.move(vaultBox.x + vaultBox.width / 2, vaultBox.y + vaultBox.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(vaultBox.x + vaultBox.width / 2 - 20, vaultBox.y + vaultBox.height / 2, { steps: 4 });
    await dashboard.mouse.move(liveMeta.centerX, liveMeta.centerY, { steps: 16 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));

    const toLive = await dashboard.evaluate(({ title }) => {
      const livePanel = document.getElementById('live-dropzone') as HTMLElement | null;
      const vaultPanel = document.getElementById('vault-dropzone') as HTMLElement | null;
      if (!livePanel || !vaultPanel) return null;
      const rows = Array.from(livePanel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      const liveSpan = Array.from(livePanel.querySelectorAll('span')).find((s) => (s.textContent ?? '').trim() === title);
      const activeEl = liveSpan?.closest<HTMLElement>('[data-tab-id]') ?? null;
      const activeRow = activeEl?.closest<HTMLElement>('[data-root-item-id]') ?? null;
      const inVault = Array.from(vaultPanel.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === title);
      return {
        panel: activeEl ? 'live' : '',
        container: activeEl ? 'root' : '',
        index: activeEl ? rows.indexOf(activeRow as HTMLElement) : -1,
        isLast: Boolean(activeEl && activeRow && rows.indexOf(activeRow) === rows.length - 1),
        hasIsland: Boolean(activeEl?.closest('[data-island-id]')),
        stillInVault: inVault,
      };
    }, { title: aTitle });
    expect(toLive?.panel).toBe('live');
    expect(toLive?.container).toBe('root');
    expect(toLive?.index).toBe(liveMeta.count);
    expect(toLive?.isLast).toBe(true);
    expect(toLive?.hasIsland).toBe(false);
    expect(toLive?.stillInVault).toBe(false);

    await dashboard.mouse.up();
    const restoredTab = await waitForTab(serviceWorker, (tab) =>
      tab.url === aTab.url && tab.id !== aTab.id,
      'restored cross-panel tab not found');
    expect(restoredTab.groupId).toBe(-1);
    const finalTabs = await getChromeTabs(serviceWorker);
    const finalB = finalTabs.find((tab) => tab.id === bTab.id);
    if (!finalB) throw new Error('Missing live B tab');
    expect(restoredTab.index ?? 0).toBeGreaterThan(finalB.index ?? 0);
    await expect(dashboard.locator(`#live-dropzone [data-tab-id="live-tab-${aTab.id}"]`)).toHaveCount(0);
    await expect(dashboard.locator(`#live-dropzone [data-tab-id="live-tab-${restoredTab.id}"]`)).toHaveCount(1);
    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      return items?.some((item) => item.title === aTitle) ?? false;
    }, { timeout: 10_000 }).toBe(false);
  });

  test('96 dragging a root tab to reorder persists and can be undone', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8 });
    const aTitle = 'E2E Drag Undo A';
    const bTitle = 'E2E Drag Undo B';
    const cTitle = 'E2E Drag Undo C';
    for (const title of [aTitle, bTitle, cTitle]) await createTabPage(context, title);
    for (const title of [aTitle, bTitle, cTitle]) await waitForTitle(dashboard, title);
    const aTab = await chromeTabByTitle(serviceWorker, aTitle);
    const bTab = await chromeTabByTitle(serviceWorker, bTitle);
    const cTab = await chromeTabByTitle(serviceWorker, cTitle);
    if (aTab.id === undefined || bTab.id === undefined || cTab.id === undefined) throw new Error('Missing tab ids');

    const cBox = await waitForStableBox(cardForTitle(dashboard, cTitle));
    await dragTo(
      dashboard,
      cardForTitle(dashboard, aTitle),
      { x: cBox.x + cBox.width / 2, y: cBox.y + cBox.height * 0.75 }
    );
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const currentA = tabs.find((tab) => tab.id === aTab.id);
      const currentB = tabs.find((tab) => tab.id === bTab.id);
      const currentC = tabs.find((tab) => tab.id === cTab.id);
      if (!currentA || !currentB || !currentC) return false;
      return (currentB.index ?? 0) < (currentC.index ?? 0) && (currentC.index ?? 0) < (currentA.index ?? 0);
    }, { timeout: 10_000 }).toBe(true);

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const currentA = tabs.find((tab) => tab.id === aTab.id);
      const currentB = tabs.find((tab) => tab.id === bTab.id);
      const currentC = tabs.find((tab) => tab.id === cTab.id);
      if (!currentA || !currentB || !currentC) return false;
      return (currentA.index ?? 0) < (currentB.index ?? 0) && (currentB.index ?? 0) < (currentC.index ?? 0);
    }, { timeout: 10_000 }).toBe(true);
    const [aBox, bBox, finalCBox] = await Promise.all([
      waitForStableBox(cardForTitle(dashboard, aTitle)),
      waitForStableBox(cardForTitle(dashboard, bTitle)),
      waitForStableBox(cardForTitle(dashboard, cTitle)),
    ]);
    expect(aBox.y).toBeLessThan(bBox.y);
    expect(bBox.y).toBeLessThan(finalCBox.y);
  });

  test('97 uiScale drag uses viewport coordinates for indicator and drop', async ({ context, serviceWorker, dashboard }) => {
    await runUiScaleDragScenario(dashboard, serviceWorker, context, 0.8);
  });

  test('98 reordering multi-tab groups can be undone with flat island indexes', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8 });
    const a1Title = 'E2E Group Undo A1';
    const a2Title = 'E2E Group Undo A2';
    const b1Title = 'E2E Group Undo B1';
    for (const title of [a1Title, a2Title, b1Title]) await createTabPage(context, title);
    for (const title of [a1Title, a2Title, b1Title]) await waitForTitle(dashboard, title);
    const a1 = await chromeTabByTitle(serviceWorker, a1Title);
    const a2 = await chromeTabByTitle(serviceWorker, a2Title);
    const b1 = await chromeTabByTitle(serviceWorker, b1Title);
    if (a1.id === undefined || a2.id === undefined || b1.id === undefined) throw new Error('Missing tab ids');
    const groupAId = await groupRealTabs(serviceWorker, [a1.id, a2.id], 'E2E Undo Group A');
    const groupBId = await groupRealTabs(serviceWorker, [b1.id], 'E2E Undo Group B');
    await expect(groupTitleForTitle(dashboard, 'E2E Undo Group A')).toBeVisible({ timeout: 10_000 });
    await expect(groupTitleForTitle(dashboard, 'E2E Undo Group B')).toBeVisible({ timeout: 10_000 });

    const headerA = groupHeaderForTitle(dashboard, 'E2E Undo Group A');
    const headerB = groupHeaderForTitle(dashboard, 'E2E Undo Group B');
    const [beforeA, beforeB] = await Promise.all([waitForStableBox(headerA), waitForStableBox(headerB)]);
    expect(beforeA.y).toBeLessThan(beforeB.y);
    await dragTo(dashboard, headerA, headerB);
    await expect.poll(async () => {
      const [boxA, boxB] = await Promise.all([headerA.boundingBox(), headerB.boundingBox()]);
      return boxA && boxB ? boxB.y - boxA.y : 0;
    }, { timeout: 10_000 }).toBeLessThan(0);

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();
    await expect.poll(async () => {
      const [boxA, boxB] = await Promise.all([headerA.boundingBox(), headerB.boundingBox()]);
      return boxA && boxB ? boxA.y - boxB.y : 0;
    }, { timeout: 10_000 }).toBeLessThan(0);
    const finalTabs = await getChromeTabs(serviceWorker);
    expect(finalTabs.find((tab) => tab.id === a1.id)?.groupId).toBe(groupAId);
    expect(finalTabs.find((tab) => tab.id === a2.id)?.groupId).toBe(groupAId);
    expect(finalTabs.find((tab) => tab.id === b1.id)?.groupId).toBe(groupBId);
  });

  test('99 pointer drag recomputes target and indicator after scroll', async ({ context, serviceWorker, dashboard }) => {
    await dashboard.setViewportSize({ width: 1100, height: 600 });
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8 });
    const titles = Array.from({ length: 8 }, (_, i) => `E2E Scroll ${i}`);
    for (const title of titles) await createTabPage(context, title);
    for (const title of titles) await waitForTitle(dashboard, title);

    const sourceTab = await chromeTabByTitle(serviceWorker, titles[0]);
    if (sourceTab.id === undefined) throw new Error('Missing scroll source tab');
    const sourceIndexBefore = sourceTab.index ?? -1;

    const listMetrics = await dashboard.evaluate(() => {
      const scrollEl = document.querySelector('[data-drop-scroll="live"]') as HTMLElement | null;
      return scrollEl ? { scrollHeight: scrollEl.scrollHeight, clientHeight: scrollEl.clientHeight } : null;
    });
    if (!listMetrics) throw new Error('Missing live scroll container');
    expect(listMetrics.scrollHeight).toBeGreaterThan(listMetrics.clientHeight + 40);

    const layout = await dashboard.evaluate(({ sourceTitle, targetTitle }) => {
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const rowTitle = (row: HTMLElement, title: string) => Array.from(row.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === title);
      const activeRow = rows.find((row) => rowTitle(row, sourceTitle));
      const targetRowIndex = rows.findIndex((row) => rowTitle(row, targetTitle));
      const targetRow = rows[targetRowIndex];
      const scrollEl = document.querySelector('[data-drop-scroll="live"]') as HTMLElement | null;
      if (!activeRow || !targetRow || targetRowIndex === -1 || !scrollEl) return null;
      const scrollRect = scrollEl.getBoundingClientRect();
      const tr = targetRow.firstElementChild?.getBoundingClientRect();
      if (!tr) return null;
      return {
        activeId: activeRow.dataset.rootItemId ?? '',
        targetRowIndex,
        rowCount: rows.length,
        targetRect: { top: tr.top, bottom: tr.bottom, height: tr.height, left: tr.left, width: tr.width },
        x: scrollRect.left + 100,
        pointerY: tr.top + tr.height * 0.75,
      };
    }, { sourceTitle: titles[0], targetTitle: titles[2] });
    if (!layout) throw new Error('Missing scroll drag layout');

    const sourceCard = cardForTitleInPanel(dashboard, '#live-dropzone', titles[0]);
    const sourceBox = await waitForStableBox(sourceCard);
    await dashboard.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2 + 12, { steps: 4 });
    await dashboard.mouse.move(layout.x, layout.pointerY, { steps: 14 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));

    const readPreview = () => dashboard.evaluate(({ activeId: aid }) => {
      const panel = document.getElementById('live-dropzone') as HTMLElement | null;
      if (!panel) return null;
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      const activeEl = panel.querySelector<HTMLElement>(`[data-tab-id="${aid}"]`);
      const activeRow = activeEl?.closest<HTMLElement>('[data-root-item-id]');
      const island = activeEl?.closest<HTMLElement>('[data-island-id]');
      return {
        panel: activeEl ? 'live' : '',
        container: activeEl ? (island ? (island.dataset.islandId ?? '') : 'root') : '',
        index: activeRow ? rows.indexOf(activeRow) : -1,
        activeId: activeRow?.dataset.rootItemId ?? '',
        rows: rows.map((row) => ({
          id: row.dataset.rootItemId ?? '',
          rect: (() => {
            const vr = row.firstElementChild?.getBoundingClientRect();
            return vr ? { top: vr.top, bottom: vr.bottom, left: vr.left, width: vr.width } : null;
          })(),
        })),
      };
    }, { activeId: layout.activeId });

    const beforeScroll = await readPreview();
    if (!beforeScroll) throw new Error('Missing preview before scroll');
    expect(beforeScroll.panel).toBe('live');
    expect(beforeScroll.container).toBe('root');
    expect(beforeScroll.index).toBe(layout.targetRowIndex);
    expect(beforeScroll.activeId).toBe(layout.activeId);
    expect(beforeScroll.rows.length).toBe(layout.rowCount);

    const scrollResult = await dashboard.evaluate(async () => {
      const scrollEl = document.querySelector('[data-drop-scroll="live"]') as HTMLElement | null;
      if (!scrollEl) return null;
      scrollEl.scrollTop = 90;
      await new Promise<void>((resolve) => setTimeout(resolve, 300));
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      return { scrollTop: scrollEl.scrollTop };
    });
    if (!scrollResult) throw new Error('Missing scroll element');
    expect(scrollResult.scrollTop).toBeGreaterThan(10);

    const afterScroll = await readPreview();
    if (!afterScroll) throw new Error('Missing preview after scroll');
    expect(afterScroll.panel).toBe('live');
    expect(afterScroll.container).toBe('root');
    expect(afterScroll.index).toBeGreaterThan(beforeScroll.index);
    expect(afterScroll.rows.length).toBe(layout.rowCount);
    expect(afterScroll.activeId).toBe(layout.activeId);
    const remainingRows = afterScroll.rows.filter((row) => row.id !== layout.activeId && row.rect);
    const activeRow = afterScroll.rows.find((row) => row.id === layout.activeId);
    const prevRow = afterScroll.index > 0 ? remainingRows[afterScroll.index - 1] : undefined;
    const nextRow = afterScroll.index < remainingRows.length ? remainingRows[afterScroll.index] : undefined;
    if (!activeRow?.rect) throw new Error('Missing preview active row rect');
    if (prevRow?.rect) expect(activeRow.rect.top).toBeGreaterThanOrEqual(prevRow.rect.bottom - 1);
    if (nextRow?.rect) expect(activeRow.rect.bottom).toBeLessThanOrEqual(nextRow.rect.top + 1);

    await dashboard.mouse.up();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const current = tabs.find((tab) => tab.id === sourceTab.id);
      return current ? (current.index ?? 0) > sourceIndexBefore : false;
    }, { timeout: 10_000 }).toBe(true);
  });

  test('100 drag targeting works with compact density, compact headers, custom padding, zero tab gap and max group gap', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, {
      tabGap: 0,
      groupTabGap: 16,
      tabDensity: 'compact',
      compactGroupHeaders: true,
      tabPaddingTop: 2,
      tabPaddingBottom: 6,
      tabPaddingLeft: 6,
      tabPaddingRight: 6,
      groupHeaderPaddingTop: 4,
      groupHeaderPaddingBottom: 4,
    });
    const g1Title = 'E2E Compact G1';
    const g2Title = 'E2E Compact G2';
    const uTitle = 'E2E Compact U';
    const vTitle = 'E2E Compact V';
    const groupTitle = 'E2E Compact Group';
    for (const title of [g1Title, g2Title, uTitle, vTitle]) await createTabPage(context, title);
    for (const title of [g1Title, g2Title, uTitle, vTitle]) await waitForTitle(dashboard, title);

    const g1 = await chromeTabByTitle(serviceWorker, g1Title);
    const g2 = await chromeTabByTitle(serviceWorker, g2Title);
    const uTab = await chromeTabByTitle(serviceWorker, uTitle);
    const vTab = await chromeTabByTitle(serviceWorker, vTitle);
    if (g1.id === undefined || g2.id === undefined || uTab.id === undefined || vTab.id === undefined) {
      throw new Error('Missing tab ids');
    }
    const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id], groupTitle);
    await waitForTitle(dashboard, groupTitle);

    const readLiveGeometry = () => dashboard.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const list = document.querySelector('#live-dropzone div.relative.shrink-0') as HTMLElement | null;
      return {
        rowIds: rows.map((row) => row.dataset.rootItemId ?? ''),
        rowTops: rows.map((row) => (row.firstElementChild as HTMLElement).getBoundingClientRect().top),
        listHeight: list?.getBoundingClientRect().height ?? 0,
      };
    });

    const enterLayout = await dashboard.evaluate(({ g1Title: t1, uTitle: tu }) => {
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const rowTitle = (row: HTMLElement, title: string) => Array.from(row.querySelectorAll('span')).some((s) => (s.textContent ?? '').trim() === title);
      const groupRow = rows.find((row) => rowTitle(row, t1));
      const uRow = rows.find((row) => rowTitle(row, tu));
      if (!groupRow || !uRow) return null;
      const gr = (groupRow.firstElementChild as HTMLElement).getBoundingClientRect();
      const ur = (uRow.firstElementChild as HTMLElement).getBoundingClientRect();
      return {
        groupId: groupRow.dataset.rootItemId ?? '',
        groupRect: { top: gr.top, bottom: gr.bottom, left: gr.left, width: gr.width },
        uRect: { top: ur.top, bottom: ur.bottom, height: ur.height },
      };
    }, { g1Title, uTitle });
    if (!enterLayout) throw new Error('Missing compact enter layout');
    expect(enterLayout.groupId).toBe(`live-group-${groupId}`);
    const enterBaseline = await readLiveGeometry();

    const enterX = enterLayout.groupRect.left + enterLayout.groupRect.width / 2;
    const enterStartY = enterLayout.uRect.top + enterLayout.uRect.height / 2;
    await dashboard.mouse.move(enterX, enterStartY);
    await dashboard.mouse.down();
    await dashboard.mouse.move(enterX, enterStartY - 12, { steps: 4 });
    await dashboard.mouse.move(enterX, enterLayout.groupRect.bottom - 1, { steps: 14 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

    const enterPreview = await dashboard.evaluate(({ activeId: aid }) => {
      const panel = document.getElementById('live-dropzone') as HTMLElement | null;
      const active = panel?.querySelector<HTMLElement>(`[data-tab-id="${aid}"]`);
      const island = active?.closest<HTMLElement>('[data-island-id]');
      if (!panel || !active) return null;
      const tabs = island
        ? Array.from(island.querySelectorAll<HTMLElement>('[data-tab-id]')).sort(
            (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top
          )
        : [];
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]'));
      return {
        panel: 'live',
        container: island ? (island.dataset.islandId ?? '') : 'root',
        index: island ? tabs.indexOf(active) : rows.findIndex((row) => row.contains(active)),
        tabCount: tabs.length,
      };
    }, { activeId: `live-tab-${uTab.id}` });
    expect(enterPreview).toEqual({ panel: 'live', container: `live-group-${groupId}`, index: 2, tabCount: 3 });
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === uTab.id)?.groupId ?? -2;
    }, { timeout: 10_000 }).toBe(groupId);
    const groupRoot = groupHeaderForTitle(dashboard, groupTitle).locator('xpath=ancestor::div[@data-index][1]');
    await expect(groupRoot.getByText(uTitle, { exact: true })).toBeVisible({ timeout: 10_000 });
    await waitForPreviewCleared(dashboard);

    const exitBaseline = await readLiveGeometry();
    expect(exitBaseline.rowIds).not.toContain(`live-tab-${uTab.id}`);

    const [vBox, uBox] = await Promise.all([
      waitForStableBox(cardForTitle(dashboard, vTitle)),
      waitForStableBox(cardForTitle(dashboard, uTitle)),
    ]);
    const exitX = vBox.x + vBox.width / 2;
    const exitStartY = uBox.y + uBox.height / 2;
    await dashboard.mouse.move(exitX, exitStartY);
    await dashboard.mouse.down();
    await dashboard.mouse.move(exitX, exitStartY + 12, { steps: 4 });
    await dashboard.mouse.move(exitX, vBox.y + vBox.height * 0.75, { steps: 12 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

    const exitPreview = await dashboard.evaluate(({ activeId: aid }) => {
      const panel = document.getElementById('live-dropzone') as HTMLElement | null;
      const active = panel?.querySelector<HTMLElement>(`[data-tab-id="${aid}"]`);
      const island = active?.closest<HTMLElement>('[data-island-id]');
      const activeRow = active?.closest<HTMLElement>('[data-root-item-id]');
      if (!panel || !active) return null;
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      return {
        panel: 'live',
        container: island ? (island.dataset.islandId ?? '') : 'root',
        index: activeRow ? rows.indexOf(activeRow) : -1,
        rowCount: rows.length,
        isLast: Boolean(activeRow && rows.indexOf(activeRow) === rows.length - 1),
      };
    }, { activeId: `live-tab-${uTab.id}` });
    expect(exitPreview).not.toBeNull();
    expect(exitPreview?.container).toBe('root');
    expect(exitPreview?.index, JSON.stringify({ baseline: exitBaseline.rowIds, exitPreview })).toBe(exitBaseline.rowIds.length);
    expect(exitPreview?.isLast).toBe(true);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.find((tab) => tab.id === uTab.id)?.groupId ?? -2;
    }, { timeout: 10_000 }).toBe(-1);
    const finalTabs = await getChromeTabs(serviceWorker);
    const finalU = finalTabs.find((tab) => tab.id === uTab.id);
    const finalV = finalTabs.find((tab) => tab.id === vTab.id);
    if (!finalU || !finalV) throw new Error('Missing final tabs');
    expect(finalV.index ?? 0).toBeLessThan(finalU.index ?? 0);
    expect(finalTabs.find((tab) => tab.id === g1.id)?.groupId).toBe(groupId);
    expect(finalTabs.find((tab) => tab.id === g2.id)?.groupId).toBe(groupId);
  });

  for (const scale of [0.5, 1.25, 2.0] as const) {
    test(`101 (${scale}) uiScale extremes keep indicator geometry and drop correct`, async ({ context, serviceWorker, dashboard }) => {
      await runUiScaleDragScenario(dashboard, serviceWorker, context, scale);
    });
  }

  test('102 keyboard drag reorders a root tab', async ({ context, serviceWorker, dashboard }) => {
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8 });
    const aTitle = 'E2E Keyboard A';
    const bTitle = 'E2E Keyboard B';
    for (const title of [aTitle, bTitle]) await createTabPage(context, title);
    for (const title of [aTitle, bTitle]) await waitForTitle(dashboard, title);
    const aTab = await chromeTabByTitle(serviceWorker, aTitle);
    const bTab = await chromeTabByTitle(serviceWorker, bTitle);
    if (aTab.id === undefined || bTab.id === undefined) throw new Error('Missing tab ids');

    const beforeTabs = await getChromeTabs(serviceWorker);
    const beforeA = beforeTabs.find((tab) => tab.id === aTab.id);
    const beforeB = beforeTabs.find((tab) => tab.id === bTab.id);
    if (!beforeA || !beforeB) throw new Error('Missing initial tabs');
    expect(beforeA.index ?? 0).toBeLessThan(beforeB.index ?? 0);

    const card = cardForTitle(dashboard, aTitle);
    await waitForStableBox(card);
    await card.focus();
    expect(await card.evaluate((el) => document.activeElement === el)).toBe(true);
    await dashboard.keyboard.press('Space');
    await dashboard.waitForTimeout(200);
    await dashboard.keyboard.press('ArrowDown');
    await dashboard.waitForTimeout(250);
    await dashboard.keyboard.press('Space');

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const currentA = tabs.find((tab) => tab.id === aTab.id);
      const currentB = tabs.find((tab) => tab.id === bTab.id);
      if (!currentA || !currentB) return false;
      return (currentB.index ?? 0) < (currentA.index ?? 0);
    }, { timeout: 10_000 }).toBe(true);
    const [aBox, bBox] = await Promise.all([
      waitForStableBox(cardForTitle(dashboard, aTitle)),
      waitForStableBox(cardForTitle(dashboard, bTitle)),
    ]);
    expect(bBox.y).toBeLessThan(aBox.y);
  });

  test('103 pointer drag maps virtualized rows to the full snapshot order', async ({ context, serviceWorker, dashboard }) => {
    await dashboard.setViewportSize({ width: 900, height: 600 });
    await applySettingsAndReload(dashboard, serviceWorker, { tabGap: 8, tabDensity: 'spacious' });
    const prefix = 'E2E Virtual';
    const titles = Array.from({ length: 32 }, (_, i) => `${prefix} ${String(i).padStart(2, '0')}`);
    for (const title of titles) await createTabPage(context, title);
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.filter((tab) => titles.includes(tab.title ?? '')).length;
    }, { timeout: 20_000 }).toBe(titles.length);
    await waitForTitle(dashboard, titles[0]);
    await dashboard.waitForTimeout(350);

    const scrollInfo = await dashboard.evaluate(async ({ prefix: p }) => {
      const scrollEl = document.querySelector('[data-drop-scroll="live"]') as HTMLElement | null;
      if (!scrollEl) return null;
      scrollEl.scrollTop = 520;
      await new Promise((resolve) => setTimeout(resolve, 300));
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const sr = scrollEl.getBoundingClientRect();
      const rows = Array.from(document.querySelectorAll('#live-dropzone [data-root-item-id]')) as HTMLElement[];
      const visible: Array<{ id: string; title: string; top: number; bottom: number; left: number; width: number }> = [];
      for (const row of rows) {
        const visual = row.firstElementChild as HTMLElement | null;
        if (!visual) continue;
        const r = visual.getBoundingClientRect();
        const title = Array.from(row.querySelectorAll('span')).map((s) => (s.textContent ?? '').trim()).find((t) => t.startsWith(p)) ?? '';
        if (!title) continue;
        const center = (r.top + r.bottom) / 2;
        if (center <= sr.top + 10 || center >= sr.bottom - 10) continue;
        visible.push({ id: row.dataset.rootItemId ?? '', title, top: r.top, bottom: r.bottom, left: r.left, width: r.width });
      }
      visible.sort((a, b) => a.top - b.top);
      return { rendered: rows.length, visible, scrollTop: scrollEl.scrollTop };
    }, { prefix });
    if (!scrollInfo) throw new Error('Missing virtualized live scroll container');
    const allTabs = await getChromeTabs(serviceWorker);
    expect(scrollInfo.scrollTop).toBeGreaterThan(10);
    expect(scrollInfo.rendered).toBeLessThan(allTabs.length);
    expect(scrollInfo.visible.length).toBeGreaterThanOrEqual(4);
    const targetEntry = scrollInfo.visible[1];
    const nextEntry = scrollInfo.visible[2];
    const sourceEntry = scrollInfo.visible[3];
    expect(sourceEntry.top).toBeGreaterThan(targetEntry.top);

    const ordered = [...allTabs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const targetPos = ordered.findIndex((tab) => tab.title === targetEntry.title);
    const sourcePos = ordered.findIndex((tab) => tab.title === sourceEntry.title);
    expect(targetPos).toBeGreaterThanOrEqual(0);
    expect(sourcePos).toBeGreaterThan(targetPos);

    const srcX = sourceEntry.left + sourceEntry.width / 2;
    const srcY = (sourceEntry.top + sourceEntry.bottom) / 2;
    const targetX = targetEntry.left + targetEntry.width / 2;
    const targetY = targetEntry.top + (targetEntry.bottom - targetEntry.top) * 0.75;
    await dashboard.mouse.move(srcX, srcY);
    await dashboard.mouse.down();
    await dashboard.mouse.move(srcX, srcY + 12, { steps: 4 });
    await dashboard.mouse.move(targetX, targetY, { steps: 12 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

    const during = await dashboard.evaluate(({ targetTitle, nextTitle, sourceTitle }) => {
      const panel = document.getElementById('live-dropzone') as HTMLElement | null;
      if (!panel) return null;
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      const rowTitles = (row: HTMLElement) => Array.from(row.querySelectorAll('span')).map((s) => (s.textContent ?? '').trim());
      const targetRow = rows.find((row) => rowTitles(row).includes(targetTitle));
      const nextRow = rows.find((row) => rowTitles(row).includes(nextTitle));
      const activeRow = rows.find((row) => rowTitles(row).includes(sourceTitle));
      if (!targetRow || !nextRow || !activeRow) return null;
      const activeEl = activeRow.querySelector<HTMLElement>('[data-tab-id]');
      const tr = (targetRow.firstElementChild as HTMLElement).getBoundingClientRect();
      const ar = (activeRow.firstElementChild as HTMLElement).getBoundingClientRect();
      const nr = (nextRow.firstElementChild as HTMLElement).getBoundingClientRect();
      return {
        container: activeEl?.closest('[data-island-id]') ? 'group' : 'root',
        targetIndex: rows.indexOf(targetRow),
        activeIndex: rows.indexOf(activeRow),
        nextIndex: rows.indexOf(nextRow),
        gapAfterTarget: ar.top - tr.bottom,
        gapAfterActive: nr.top - ar.bottom,
      };
    }, { targetTitle: targetEntry.title, nextTitle: nextEntry.title, sourceTitle: sourceEntry.title });
    if (!during) throw new Error('Missing virtualized live preview');
    expect(during.container).toBe('root');
    expect(during.activeIndex).toBe(during.targetIndex + 1);
    expect(during.nextIndex).toBe(during.activeIndex + 1);
    expect(during.gapAfterTarget).toBeGreaterThanOrEqual(-1);
    expect(during.gapAfterTarget).toBeLessThanOrEqual(16);
    expect(during.gapAfterActive).toBeGreaterThanOrEqual(-1);
    expect(during.gapAfterActive).toBeLessThanOrEqual(16);
    expect(Math.abs(during.gapAfterTarget - during.gapAfterActive)).toBeLessThanOrEqual(4);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const sorted = [...tabs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      const sourceIdx = sorted.findIndex((tab) => tab.title === sourceEntry.title);
      const targetIdx = sorted.findIndex((tab) => tab.title === targetEntry.title);
      return sourceIdx === targetIdx + 1;
    }, { timeout: 10_000 }).toBe(true);
  });

  test('104 vault group reorder and tab entry work with compact density, compact headers and group gaps', async ({ serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-cfg-a', 'E2E Vault Cfg A', [
        makeVaultTab('vault-cfg-a1', 'E2E Vault Cfg A1', 'https://vault-cfg-a1.test/'),
        makeVaultTab('vault-cfg-a2', 'E2E Vault Cfg A2', 'https://vault-cfg-a2.test/'),
      ]),
      makeVaultGroup('vault-cfg-b', 'E2E Vault Cfg B', [
        makeVaultTab('vault-cfg-b1', 'E2E Vault Cfg B1', 'https://vault-cfg-b1.test/'),
      ]),
      makeVaultTab('vault-cfg-loose', 'E2E Vault Cfg Loose', 'https://vault-cfg-loose.test/'),
    ], {
      tabGap: 16,
      groupTabGap: 0,
      tabDensity: 'compact',
      compactGroupHeaders: true,
      tabPaddingTop: 2,
      tabPaddingBottom: 8,
      groupHeaderPaddingTop: 6,
      groupHeaderPaddingBottom: 2,
    });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    const vault = '#vault-dropzone';
    const titleA = 'E2E Vault Cfg A';
    const titleB = 'E2E Vault Cfg B';
    const looseTitle = 'E2E Vault Cfg Loose';
    await expect(dashboard.locator(vault).getByText(titleA).first()).toBeVisible({ timeout: 10_000 });
    await expect(dashboard.locator(vault).getByText(titleB).first()).toBeVisible({ timeout: 10_000 });
    await expect(dashboard.locator(vault).getByText(looseTitle, { exact: true })).toBeVisible({ timeout: 10_000 });

    const vaultHeader = (title: string) => dashboard
      .locator('#vault-dropzone span[title="Double-click to rename"]')
      .filter({ hasText: title })
      .first()
      .locator('xpath=ancestor::div[contains(@class,"cursor-grab")][1]');
    const headerA = vaultHeader(titleA);
    const headerB = vaultHeader(titleB);
    const [boxA, boxB] = await Promise.all([waitForStableBox(headerA), waitForStableBox(headerB)]);
    expect(boxA.y).toBeLessThan(boxB.y);

    await dashboard.mouse.move(boxB.x + boxB.width / 2, boxB.y + boxB.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(boxB.x + boxB.width / 2 + 12, boxB.y + boxB.height / 2, { steps: 4 });
    await dashboard.mouse.move(boxA.x + boxA.width / 2, boxA.y + boxA.height / 2, { steps: 12 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const groupPreview = await dashboard.evaluate(() => {
      const panel = document.getElementById('vault-dropzone') as HTMLElement | null;
      if (!panel) return null;
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      const order = rows.map((row) => row.getAttribute('data-root-item-id') ?? '');
      const activeIsland = panel.querySelector('[data-island-id="vault-cfg-b"]');
      return { panel: activeIsland ? 'vault' : '', order, activeRootIndex: order.indexOf('vault-cfg-b') };
    });
    if (!groupPreview) throw new Error('Missing vault group preview');
    expect(groupPreview.panel).toBe('vault');
    expect(groupPreview.order).toEqual(['vault-cfg-b', 'vault-cfg-a', 'vault-cfg-loose']);
    expect(groupPreview.activeRootIndex).toBe(0);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.id).join(',');
    }, { timeout: 10_000 }).toBe('vault-cfg-b,vault-cfg-a,vault-cfg-loose');
    await expect.poll(async () => {
      const [a, b] = await Promise.all([headerA.boundingBox(), headerB.boundingBox()]);
      return a && b ? b.y - a.y : 0;
    }, { timeout: 10_000 }).toBeLessThan(0);
    await waitForPreviewCleared(dashboard);

    const groupARect = await dashboard.evaluate((title) => {
      const rows = Array.from(document.querySelectorAll('#vault-dropzone [data-root-item-id]')) as HTMLElement[];
      const row = rows.find((r) => (r.querySelector('span[title="Double-click to rename"]')?.textContent ?? '').trim().startsWith(title));
      const visual = row?.firstElementChild as HTMLElement | null | undefined;
      if (!visual) return null;
      const r = visual.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, width: r.width };
    }, titleA);
    if (!groupARect) throw new Error('Missing vault group layout');
    const looseBox = await waitForStableBox(cardForTitleInPanel(dashboard, vault, looseTitle));
    const x = groupARect.left + groupARect.width / 2;
    await dashboard.mouse.move(looseBox.x + looseBox.width / 2, looseBox.y + looseBox.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(looseBox.x + looseBox.width / 2, looseBox.y + looseBox.height / 2 - 12, { steps: 4 });
    await dashboard.mouse.move(x, groupARect.bottom - 1, { steps: 14 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const tabPreview = await dashboard.evaluate(({ title }) => {
      const panel = document.getElementById('vault-dropzone') as HTMLElement | null;
      if (!panel) return null;
      const span = Array.from(panel.querySelectorAll('span')).find((s) => (s.textContent ?? '').trim() === title);
      const active = span?.closest<HTMLElement>('[data-tab-id]') ?? null;
      const island = active?.closest<HTMLElement>('[data-island-id]') ?? null;
      const tabs = island
        ? Array.from(island.querySelectorAll<HTMLElement>('[data-tab-id]')).sort(
            (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top
          )
        : [];
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      return {
        panel: active ? 'vault' : '',
        container: island ? (island.dataset.islandId ?? '') : 'root',
        index: island ? tabs.indexOf(active) : -1,
        tabCount: tabs.length,
        rootOrder: rows.map((row) => row.getAttribute('data-root-item-id') ?? ''),
      };
    }, { title: looseTitle });
    if (!tabPreview) throw new Error('Missing vault tab preview');
    expect(tabPreview.panel).toBe('vault');
    expect(tabPreview.container).toBe('vault-cfg-a');
    expect(tabPreview.index).toBe(2);
    expect(tabPreview.tabCount).toBe(3);
    expect(tabPreview.rootOrder).toEqual(['vault-cfg-b', 'vault-cfg-a']);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string; tabs?: Array<{ id?: string }> }>>(serviceWorker, 'vault_local');
      const group = items?.find((item) => item.id === 'vault-cfg-a');
      return (group?.tabs ?? []).map((tab) => tab.id).join(',');
    }, { timeout: 10_000 }).toBe('vault-cfg-a1,vault-cfg-a2,vault-cfg-loose');
    const items = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
    expect(items?.map((item) => item.id)).toEqual(['vault-cfg-b', 'vault-cfg-a']);
  });

  test('105 dragging a live group to an empty vault and back keeps its tabs and group', async ({ context, serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [], { tabGap: 8 });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    const a1Title = 'E2E Cross Group A1';
    const a2Title = 'E2E Cross Group A2';
    const groupTitle = 'E2E Cross Group';
    for (const title of [a1Title, a2Title]) await createTabPage(context, title);
    for (const title of [a1Title, a2Title]) await waitForTitle(dashboard, title);
    const a1 = await chromeTabByTitle(serviceWorker, a1Title);
    const a2 = await chromeTabByTitle(serviceWorker, a2Title);
    if (a1.id === undefined || a2.id === undefined) throw new Error('Missing tab ids');
    await groupRealTabs(serviceWorker, [a1.id, a2.id], groupTitle);
    await waitForTitle(dashboard, groupTitle);

    const header = groupHeaderForTitle(dashboard, groupTitle);
    const headerBox = await waitForStableBox(header);
    const vaultCenter = await dashboard.evaluate(() => {
      const r = document.getElementById('vault-dropzone')?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    });
    if (!vaultCenter) throw new Error('Missing vault panel');
    await dashboard.mouse.move(headerBox.x + headerBox.width / 2, headerBox.y + headerBox.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(headerBox.x + headerBox.width / 2 + 12, headerBox.y + headerBox.height / 2, { steps: 4 });
    await dashboard.mouse.move(vaultCenter.x, vaultCenter.y, { steps: 16 });
    await dashboard.waitForTimeout(100);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ title?: string; tabs?: Array<{ title?: string }> }>>(serviceWorker, 'vault_local');
      const group = items?.find((item) => item.title === groupTitle);
      return group ? (group.tabs ?? []).map((tab) => tab.title).join(',') : '';
    }, { timeout: 10_000 }).toBe(`${a1Title},${a2Title}`);
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.title === a1Title || tab.title === a2Title);
    }, { timeout: 10_000 }).toBe(false);
    await expect(cardForTitleInPanel(dashboard, '#vault-dropzone', a1Title)).toBeVisible({ timeout: 10_000 });
    await waitForPreviewCleared(dashboard);

    const vaultHeader = dashboard
      .locator('#vault-dropzone span[title="Double-click to rename"]')
      .filter({ hasText: groupTitle })
      .first()
      .locator('xpath=ancestor::div[contains(@class,"cursor-grab")][1]');
    const vaultHeaderBox = await waitForStableBox(vaultHeader);
    const liveTarget = await dashboard.evaluate(() => {
      const r = document.getElementById('live-dropzone')?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + Math.min(120, r.height / 2) } : null;
    });
    if (!liveTarget) throw new Error('Missing live panel');
    await dashboard.mouse.move(vaultHeaderBox.x + vaultHeaderBox.width / 2, vaultHeaderBox.y + vaultHeaderBox.height / 2);
    await dashboard.mouse.down();
    await dashboard.mouse.move(vaultHeaderBox.x + vaultHeaderBox.width / 2 - 12, vaultHeaderBox.y + vaultHeaderBox.height / 2, { steps: 4 });
    await dashboard.mouse.move(liveTarget.x, liveTarget.y, { steps: 16 });
    await dashboard.waitForTimeout(100);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      return serviceWorker.evaluate(async ({ url1, url2, expectedTitle }) => {
        const tabs = await chrome.tabs.query({});
        const restored = tabs.filter((tab) => tab.url === url1 || tab.url === url2);
        if (restored.length !== 2) return false;
        const groupId = restored[0].groupId ?? -1;
        if (groupId === -1 || !restored.every((tab) => tab.groupId === groupId)) return false;
        const group = await chrome.tabGroups.get(groupId);
        return group.title === expectedTitle;
      }, { url1: a1.url, url2: a2.url, expectedTitle: groupTitle });
    }, { timeout: 12_000 }).toBe(true);
  });

  test('106 pointer drag maps virtualized vault rows to the full snapshot order', async ({ serviceWorker, dashboard }) => {
    await dashboard.setViewportSize({ width: 900, height: 600 });
    const prefix = 'E2E Vault Virtual';
    const items = Array.from({ length: 34 }, (_, i) =>
      makeVaultTab(`vault-virtual-${i}`, `${prefix} ${String(i).padStart(2, '0')}`, `https://vault-virtual-${i}.test/`)
    );
    await seedLocalVault(serviceWorker, items, { tabGap: 8, tabDensity: 'spacious' });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText(items[0].title, { exact: true })).toBeVisible({ timeout: 10_000 });
    await dashboard.waitForTimeout(300);

    const scrollInfo = await dashboard.evaluate(async ({ prefix: p }) => {
      const scrollEl = document.querySelector('[data-drop-scroll="vault"]') as HTMLElement | null;
      if (!scrollEl) return null;
      scrollEl.scrollTop = 520;
      await new Promise((resolve) => setTimeout(resolve, 300));
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const sr = scrollEl.getBoundingClientRect();
      const rows = Array.from(document.querySelectorAll('#vault-dropzone [data-root-item-id]')) as HTMLElement[];
      const visible: Array<{ id: string; title: string; top: number; bottom: number; left: number; width: number }> = [];
      for (const row of rows) {
        const visual = row.firstElementChild as HTMLElement | null;
        if (!visual) continue;
        const r = visual.getBoundingClientRect();
        const title = Array.from(row.querySelectorAll('span')).map((s) => (s.textContent ?? '').trim()).find((t) => t.startsWith(p)) ?? '';
        if (!title) continue;
        const center = (r.top + r.bottom) / 2;
        if (center <= sr.top + 10 || center >= sr.bottom - 10) continue;
        visible.push({ id: row.dataset.rootItemId ?? '', title, top: r.top, bottom: r.bottom, left: r.left, width: r.width });
      }
      visible.sort((a, b) => a.top - b.top);
      return { rendered: rows.length, visible, scrollTop: scrollEl.scrollTop };
    }, { prefix });
    if (!scrollInfo) throw new Error('Missing virtualized vault scroll container');
    expect(scrollInfo.scrollTop).toBeGreaterThan(10);
    expect(scrollInfo.rendered).toBeLessThan(items.length);
    expect(scrollInfo.visible.length).toBeGreaterThanOrEqual(4);
    const targetEntry = scrollInfo.visible[1];
    const nextEntry = scrollInfo.visible[2];
    const sourceEntry = scrollInfo.visible[3];
    const targetPos = items.findIndex((item) => item.id === targetEntry.id);
    const sourcePos = items.findIndex((item) => item.id === sourceEntry.id);
    expect(targetPos).toBeGreaterThanOrEqual(0);
    expect(sourcePos).toBeGreaterThan(targetPos);

    const srcX = sourceEntry.left + sourceEntry.width / 2;
    const srcY = (sourceEntry.top + sourceEntry.bottom) / 2;
    const targetX = targetEntry.left + targetEntry.width / 2;
    const targetY = targetEntry.top + (targetEntry.bottom - targetEntry.top) * 0.75;
    await dashboard.mouse.move(srcX, srcY);
    await dashboard.mouse.down();
    await dashboard.mouse.move(srcX, srcY + 12, { steps: 4 });
    await dashboard.mouse.move(targetX, targetY, { steps: 12 });
    await dashboard.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

    const during = await dashboard.evaluate(({ targetTitle, nextTitle, sourceTitle }) => {
      const panel = document.getElementById('vault-dropzone') as HTMLElement | null;
      if (!panel) return null;
      const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-root-item-id]')).sort(
        (a, b) => (a.firstElementChild as HTMLElement).getBoundingClientRect().top - (b.firstElementChild as HTMLElement).getBoundingClientRect().top
      );
      const rowTitles = (row: HTMLElement) => Array.from(row.querySelectorAll('span')).map((s) => (s.textContent ?? '').trim());
      const targetRow = rows.find((row) => rowTitles(row).includes(targetTitle));
      const nextRow = rows.find((row) => rowTitles(row).includes(nextTitle));
      const activeRow = rows.find((row) => rowTitles(row).includes(sourceTitle));
      if (!targetRow || !nextRow || !activeRow) return null;
      const activeEl = activeRow.querySelector<HTMLElement>('[data-tab-id]');
      const tr = (targetRow.firstElementChild as HTMLElement).getBoundingClientRect();
      const ar = (activeRow.firstElementChild as HTMLElement).getBoundingClientRect();
      const nr = (nextRow.firstElementChild as HTMLElement).getBoundingClientRect();
      return {
        panel: activeEl ? 'vault' : '',
        container: activeEl?.closest('[data-island-id]') ? 'group' : 'root',
        activeId: activeEl?.getAttribute('data-tab-id') ?? '',
        rootItemId: activeRow.getAttribute('data-root-item-id') ?? '',
        targetIndex: rows.indexOf(targetRow),
        activeIndex: rows.indexOf(activeRow),
        nextIndex: rows.indexOf(nextRow),
        gapAfterTarget: ar.top - tr.bottom,
        gapAfterActive: nr.top - ar.bottom,
      };
    }, { targetTitle: targetEntry.title, nextTitle: nextEntry.title, sourceTitle: sourceEntry.title });
    if (!during) throw new Error('Missing virtualized vault preview');
    expect(during.panel).toBe('vault');
    expect(during.container).toBe('root');
    expect(during.activeId).toBe(sourceEntry.id);
    expect(during.rootItemId).toBe(sourceEntry.id);
    expect(during.activeIndex).toBe(during.targetIndex + 1);
    expect(during.nextIndex).toBe(during.activeIndex + 1);
    expect(during.gapAfterTarget).toBeGreaterThanOrEqual(-1);
    expect(during.gapAfterTarget).toBeLessThanOrEqual(16);
    expect(during.gapAfterActive).toBeGreaterThanOrEqual(-1);
    expect(during.gapAfterActive).toBeLessThanOrEqual(16);
    expect(Math.abs(during.gapAfterTarget - during.gapAfterActive)).toBeLessThanOrEqual(4);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const order = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
      const ids = (order ?? []).map((item) => item.id);
      return ids.indexOf(sourceEntry.id) === targetPos + 1;
    }, { timeout: 10_000 }).toBe(true);
  });

  test('107 live to vault root slot previews and drops at the pointer position', async ({ context, serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-slot-g', 'E2E Slot Vault Group', [
        makeVaultTab('vault-slot-g1', 'E2E Slot Vault G1', 'https://vault-slot-g1.test/'),
      ]),
      makeVaultTab('vault-slot-loose', 'E2E Slot Vault Loose', 'https://vault-slot-loose.test/'),
    ], { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Slot Vault Loose', { exact: true })).toBeVisible({ timeout: 10_000 });

    const sourceTitle = 'E2E Root Slot Source';
    await createTabPage(context, sourceTitle);
    await waitForTitle(dashboard, sourceTitle);
    const sourceTab = await chromeTabByTitle(serviceWorker, sourceTitle);
    if (sourceTab.id === undefined) throw new Error('Missing source tab id');
    const activeId = `live-tab-${sourceTab.id}`;

    const looseRow = await rowRectByTitle(dashboard, 'vault', 'E2E Slot Vault Loose');
    const vaultX = await panelCenterX(dashboard, 'vault');
    const sourceBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', sourceTitle));
    await dragAcrossPanels(dashboard, sourceBox, vaultX, looseRow.top + 2);

    const preview = await activePlacement(dashboard, 'vault', activeId);
    if (!preview) throw new Error('Missing vault preview');
    expect(preview.inPanel).toBe(true);
    expect(preview.container).toBe('root');
    expect(preview.index).toBe(1);
    expect(preview.rootOrder).toEqual(['vault-slot-g', activeId, 'vault-slot-loose']);
    expect((await activePlacement(dashboard, 'live', activeId))?.inPanel).toBe(false);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.title).join(',');
    }, { timeout: 10_000 }).toBe('E2E Slot Vault Group,E2E Root Slot Source,E2E Slot Vault Loose');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.id === sourceTab.id);
    }, { timeout: 10_000 }).toBe(false);
  });

  test('108 live to vault drops inside an expanded vault group at the chosen tab index', async ({ context, serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-in-g', 'E2E In Vault Group', [
        makeVaultTab('vault-in-g1', 'E2E In Vault G1', 'https://in-vault-g1.test/'),
        makeVaultTab('vault-in-g2', 'E2E In Vault G2', 'https://in-vault-g2.test/'),
      ]),
      makeVaultTab('vault-in-loose', 'E2E In Vault Loose', 'https://in-vault-loose.test/'),
    ], { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E In Vault G2', { exact: true })).toBeVisible({ timeout: 10_000 });

    const sourceTitle = 'E2E Vault Group Drop Source';
    await createTabPage(context, sourceTitle);
    await waitForTitle(dashboard, sourceTitle);
    const sourceTab = await chromeTabByTitle(serviceWorker, sourceTitle);
    if (sourceTab.id === undefined) throw new Error('Missing source tab id');
    const activeId = `live-tab-${sourceTab.id}`;

    const g2Tab = await tabRectByTitle(dashboard, 'vault', 'E2E In Vault G2');
    const vaultX = await panelCenterX(dashboard, 'vault');
    const sourceBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', sourceTitle));
    await dragAcrossPanels(dashboard, sourceBox, vaultX, g2Tab.top + Math.min(3, g2Tab.height / 3));

    const preview = await activePlacement(dashboard, 'vault', activeId);
    if (!preview) throw new Error('Missing vault group preview');
    expect(preview.inPanel).toBe(true);
    expect(preview.container).toBe('vault-in-g');
    expect(preview.index).toBe(1);
    expect(preview.tabCount).toBe(3);
    expect(preview.rootOrder).toEqual(['vault-in-g', 'vault-in-loose']);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string; tabs?: Array<{ title?: string }> }>>(serviceWorker, 'vault_local');
      const group = items?.find((item) => item.id === 'vault-in-g');
      return (group?.tabs ?? []).map((tab) => tab.title).join(',');
    }, { timeout: 10_000 }).toBe('E2E In Vault G1,E2E Vault Group Drop Source,E2E In Vault G2');
    const items = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
    expect(items?.map((item) => item.id)).toEqual(['vault-in-g', 'vault-in-loose']);
  });

  test('109 vault to live root slot inserts at the chosen position and removes the vault item', async ({ context, serviceWorker, dashboard }) => {
    await routeHtmlPage(context, 'https://out-vault-tab.test/', 'E2E Out Vault Tab');
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-out-g', 'E2E Out Vault Group', [
        makeVaultTab('vault-out-g1', 'E2E Out Vault G1', 'https://out-vault-g1.test/'),
      ]),
      makeVaultTab('vault-out-tab', 'E2E Out Vault Tab', 'https://out-vault-tab.test/'),
    ], { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Out Vault Tab', { exact: true })).toBeVisible({ timeout: 10_000 });

    const markerTitle = 'E2E Out Live Marker';
    await createTabPage(context, markerTitle);
    await waitForTitle(dashboard, markerTitle);
    const markerTab = await chromeTabByTitle(serviceWorker, markerTitle);
    if (markerTab.id === undefined) throw new Error('Missing marker tab id');
    const markerId = `live-tab-${markerTab.id}`;
    const orderBefore = await rootOrder(dashboard, 'live');
    const markerIndex = orderBefore.indexOf(markerId);
    expect(markerIndex).toBeGreaterThan(0);

    const markerRow = await rowRectByTitle(dashboard, 'live', markerTitle);
    const liveX = await panelCenterX(dashboard, 'live');
    const vaultBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E Out Vault Tab'));
    await dragAcrossPanels(dashboard, vaultBox, liveX, markerRow.top + 2);

    const preview = await activePlacement(dashboard, 'live', 'vault-out-tab');
    if (!preview) throw new Error('Missing live preview');
    expect(preview.inPanel).toBe(true);
    expect(preview.container).toBe('root');
    expect(preview.index).toBe(markerIndex);
    const expectedOrder = [...orderBefore];
    expectedOrder.splice(markerIndex, 0, 'vault-out-tab');
    expect(preview.rootOrder).toEqual(expectedOrder);
    expect((await activePlacement(dashboard, 'vault', 'vault-out-tab'))?.inPanel).toBe(false);
    await dashboard.mouse.up();

    const restored = await waitForTab(serviceWorker, (tab) => tab.url === 'https://out-vault-tab.test/', 'restored vault tab not found');
    expect(restored.groupId).toBe(-1);
    expect(restored.index).toBe(markerIndex);
    const markerAfter = await chromeTabByTitle(serviceWorker, markerTitle);
    expect(restored.index ?? 0).toBeLessThan(markerAfter.index ?? 0);
    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string; title?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.title).join(',');
    }, { timeout: 10_000 }).toBe('E2E Out Vault Group');
  });

  test('110 vault to live drops inside an expanded live group at the chosen tab index', async ({ context, serviceWorker, dashboard }) => {
    await routeHtmlPage(context, 'https://join-group-vault.test/', 'E2E Join Vault Tab');
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-join-tab', 'E2E Join Vault Tab', 'https://join-group-vault.test/'),
      makeVaultTab('vault-join-loose', 'E2E Join Vault Loose', 'https://join-vault-loose.test/'),
    ], { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Join Vault Tab', { exact: true })).toBeVisible({ timeout: 10_000 });

    const g1Title = 'E2E Join G1';
    const g2Title = 'E2E Join G2';
    for (const title of [g1Title, g2Title]) await createTabPage(context, title);
    for (const title of [g1Title, g2Title]) await waitForTitle(dashboard, title);
    const g1 = await chromeTabByTitle(serviceWorker, g1Title);
    const g2 = await chromeTabByTitle(serviceWorker, g2Title);
    if (g1.id === undefined || g2.id === undefined) throw new Error('Missing live group tab ids');
    const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id], 'E2E Join Live Group');
    await waitForTitle(dashboard, 'E2E Join Live Group');
    const liveGroupId = `live-group-${groupId}`;
    const orderBefore = await rootOrder(dashboard, 'live');
    expect(orderBefore).toContain(liveGroupId);

    const g2Rect = await tabRectByTitle(dashboard, 'live', g2Title);
    const liveX = await panelCenterX(dashboard, 'live');
    const vaultBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E Join Vault Tab'));
    await dragAcrossPanels(dashboard, vaultBox, liveX, g2Rect.top + Math.min(3, g2Rect.height / 3));

    const preview = await activePlacement(dashboard, 'live', 'vault-join-tab');
    if (!preview) throw new Error('Missing live group preview');
    expect(preview.inPanel).toBe(true);
    expect(preview.container).toBe(liveGroupId);
    expect(preview.index).toBe(1);
    expect(preview.tabCount).toBe(3);
    expect(preview.rootOrder).toEqual(orderBefore);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      return serviceWorker.evaluate(async () => {
        const tabs = await chrome.tabs.query({});
        const restored = tabs.find((tab) => tab.url === 'https://join-group-vault.test/');
        const g1 = tabs.find((tab) => tab.title === 'E2E Join G1');
        const g2 = tabs.find((tab) => tab.title === 'E2E Join G2');
        if (!restored || !g1 || !g2) return null;
        const sorted = [...tabs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
        return {
          order: sorted
            .filter((tab) => tab.groupId === restored.groupId && restored.groupId !== -1)
            .map((tab) => (tab.id === restored.id ? 'restored' : tab.title))
            .join(','),
          sameGroup: restored.groupId !== -1 && restored.groupId === g1.groupId && restored.groupId === g2.groupId,
          indexBetween: (g1.index ?? 0) < (restored.index ?? 0) && (restored.index ?? 0) < (g2.index ?? 0),
        };
      });
    }, { timeout: 10_000 }).toEqual({ order: 'E2E Join G1,restored,E2E Join G2', sameGroup: true, indexBetween: true });

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.id).join(',');
    }, { timeout: 10_000 }).toBe('vault-join-loose');
  });

  test('111 live group dropped on the vault lands at the hovered root slot', async ({ context, serviceWorker, dashboard }) => {
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-cross-g', 'E2E Cross Vault Group', [
        makeVaultTab('vault-cross-g1', 'E2E Cross Vault G1', 'https://cross-vault-g1.test/'),
      ]),
      makeVaultTab('vault-cross-loose', 'E2E Cross Vault Loose', 'https://cross-vault-loose.test/'),
      makeVaultTab('vault-cross-end', 'E2E Cross Vault End', 'https://cross-vault-end.test/'),
    ], { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Cross Vault End', { exact: true })).toBeVisible({ timeout: 10_000 });

    const l1Title = 'E2E Cross Live L1';
    const l2Title = 'E2E Cross Live L2';
    for (const title of [l1Title, l2Title]) await createTabPage(context, title);
    for (const title of [l1Title, l2Title]) await waitForTitle(dashboard, title);
    const l1 = await chromeTabByTitle(serviceWorker, l1Title);
    const l2 = await chromeTabByTitle(serviceWorker, l2Title);
    if (l1.id === undefined || l2.id === undefined) throw new Error('Missing live group tab ids');
    const groupId = await groupRealTabs(serviceWorker, [l1.id, l2.id], 'E2E Cross Live Group');
    await waitForTitle(dashboard, 'E2E Cross Live Group');
    const liveGroupId = `live-group-${groupId}`;

    const endRow = await rowRectByTitle(dashboard, 'vault', 'E2E Cross Vault End');
    const vaultX = await panelCenterX(dashboard, 'vault');
    const headerBox = await waitForStableBox(groupHeaderForTitle(dashboard, 'E2E Cross Live Group'));
    await dragAcrossPanels(dashboard, headerBox, vaultX, endRow.top + 2);

    const preview = await activePlacement(dashboard, 'vault', liveGroupId);
    if (!preview) throw new Error('Missing vault group header preview');
    expect(preview.inPanel).toBe(true);
    expect(preview.container).toBe('root');
    expect(preview.index).toBe(2);
    expect(preview.tabCount).toBe(2);
    expect(preview.rootOrder).toEqual(['vault-cross-g', 'vault-cross-loose', liveGroupId, 'vault-cross-end']);
    expect((await activePlacement(dashboard, 'live', liveGroupId))?.inPanel).toBe(false);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.title).join(',');
    }, { timeout: 10_000 }).toBe('E2E Cross Vault Group,E2E Cross Vault Loose,E2E Cross Live Group,E2E Cross Vault End');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.title === l1Title || tab.title === l2Title);
    }, { timeout: 10_000 }).toBe(false);
  });

  test('112 vault group dropped on the live list lands at the hovered root slot and undo restores it', async ({ context, serviceWorker, dashboard }) => {
    await routeHtmlPage(context, 'https://head-vault-v1.test/', 'E2E Head Vault V1');
    await routeHtmlPage(context, 'https://head-vault-v2.test/', 'E2E Head Vault V2');
    await seedLocalVault(serviceWorker, [
      makeVaultGroup('vault-head-g', 'E2E Vault Head Group', [
        makeVaultTab('vault-head-v1', 'E2E Head Vault V1', 'https://head-vault-v1.test/'),
        makeVaultTab('vault-head-v2', 'E2E Head Vault V2', 'https://head-vault-v2.test/'),
      ]),
      makeVaultTab('vault-head-loose', 'E2E Head Vault Loose', 'https://head-vault-loose.test/'),
    ], { tabGap: 8, groupTabGap: DEFAULT_GROUP_TAB_GAP });
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText('E2E Vault Head Group').first()).toBeVisible({ timeout: 10_000 });

    const markerTitle = 'E2E Vault Head Marker';
    await createTabPage(context, markerTitle);
    await waitForTitle(dashboard, markerTitle);
    const marker = await chromeTabByTitle(serviceWorker, markerTitle);
    if (marker.id === undefined) throw new Error('Missing marker tab id');
    const markerId = `live-tab-${marker.id}`;
    const orderBefore = await rootOrder(dashboard, 'live');
    const markerIndex = orderBefore.indexOf(markerId);
    expect(markerIndex).toBeGreaterThan(0);

    const markerRow = await rowRectByTitle(dashboard, 'live', markerTitle);
    const liveX = await panelCenterX(dashboard, 'live');
    const vaultHeader = dashboard
      .locator('#vault-dropzone span[title="Double-click to rename"]')
      .filter({ hasText: 'E2E Vault Head Group' })
      .first()
      .locator('xpath=ancestor::div[contains(@class,"cursor-grab")][1]');
    const headerBox = await waitForStableBox(vaultHeader);
    await dragAcrossPanels(dashboard, headerBox, liveX, markerRow.top + 2);

    const preview = await activePlacement(dashboard, 'live', 'vault-head-g');
    if (!preview) throw new Error('Missing live group header preview');
    expect(preview.inPanel).toBe(true);
    expect(preview.container).toBe('root');
    expect(preview.index).toBe(markerIndex);
    expect(preview.tabCount).toBe(2);
    const expectedOrder = [...orderBefore];
    expectedOrder.splice(markerIndex, 0, 'vault-head-g');
    expect(preview.rootOrder).toEqual(expectedOrder);
    await dashboard.mouse.up();

    await expect.poll(async () => {
      return serviceWorker.evaluate(async () => {
        const tabs = await chrome.tabs.query({});
        const grouped = tabs
          .filter((tab) => tab.url === 'https://head-vault-v1.test/' || tab.url === 'https://head-vault-v2.test/')
          .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
        if (grouped.length !== 2) return null;
        const groupId = grouped[0].groupId ?? -1;
        if (groupId === -1 || !grouped.every((tab) => tab.groupId === groupId)) return null;
        const group = await chrome.tabGroups.get(groupId);
        return {
          order: grouped.map((tab) => tab.url).join(','),
          title: group.title,
          firstIndex: grouped[0].index,
          lastIndex: grouped[1].index,
        };
      });
    }, { timeout: 10_000 }).toEqual({
      order: 'https://head-vault-v1.test/,https://head-vault-v2.test/',
      title: 'E2E Vault Head Group',
      firstIndex: markerIndex,
      lastIndex: markerIndex + 1,
    });
    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.id).join(',');
    }, { timeout: 10_000 }).toBe('vault-head-loose');

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();
    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.id).join(',');
    }, { timeout: 10_000 }).toBe('vault-head-g,vault-head-loose');
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return tabs.some((tab) => tab.url === 'https://head-vault-v1.test/' || tab.url === 'https://head-vault-v2.test/');
    }, { timeout: 10_000 }).toBe(false);
    expect((await chromeTabByTitle(serviceWorker, markerTitle)).id).toBe(marker.id);
  });

  for (const variant of CORE_FORMAT_VARIANTS) {
    test(`113 (${variant.name}) root and group tabs reorder and seam targeting at the smallest gap`, async ({ context, serviceWorker, dashboard }) => {
      await applySettingsAndReload(dashboard, serviceWorker, variant.settings);
      const prefix = `E2E ${variant.name}`;
      const g1Title = `${prefix} G1`;
      const g2Title = `${prefix} G2`;
      const h1Title = `${prefix} H1`;
      const h2Title = `${prefix} H2`;
      const aTitle = `${prefix} A`;
      const bTitle = `${prefix} B`;
      const groupOneTitle = `${prefix} Group One`;
      const groupTwoTitle = `${prefix} Group Two`;
      for (const title of [g1Title, g2Title, h1Title, h2Title, aTitle, bTitle]) await createTabPage(context, title);
      for (const title of [g1Title, g2Title, h1Title, h2Title, aTitle, bTitle]) await waitForTitle(dashboard, title);
      const g1 = await chromeTabByTitle(serviceWorker, g1Title);
      const g2 = await chromeTabByTitle(serviceWorker, g2Title);
      const h1 = await chromeTabByTitle(serviceWorker, h1Title);
      const h2 = await chromeTabByTitle(serviceWorker, h2Title);
      const aTab = await chromeTabByTitle(serviceWorker, aTitle);
      const bTab = await chromeTabByTitle(serviceWorker, bTitle);
      if (g1.id === undefined || g2.id === undefined || h1.id === undefined || h2.id === undefined || aTab.id === undefined || bTab.id === undefined) {
        throw new Error('Missing tab ids');
      }
      const groupOneId = await groupRealTabs(serviceWorker, [g1.id, g2.id], groupOneTitle);
      const groupTwoId = await groupRealTabs(serviceWorker, [h1.id, h2.id], groupTwoTitle);
      await waitForTitle(dashboard, groupOneTitle);
      await waitForTitle(dashboard, groupTwoTitle);

      // Root tab reorder.
      const aBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', aTitle));
      const bRect = await tabRectByTitle(dashboard, 'live', bTitle);
      const aActiveId = `live-tab-${aTab.id}`;
      const bId = `live-tab-${bTab.id}`;
      await dragWithinPanel(dashboard, aBox, aBox.x + aBox.width / 2, bRect.top + bRect.height * 0.75);
      const rootPreview = await activePlacement(dashboard, 'live', aActiveId);
      if (!rootPreview) throw new Error('Missing root reorder preview');
      expect(rootPreview.container).toBe('root');
      expect(rootPreview.rootOrder.slice(-2)).toEqual([bId, aActiveId]);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        return (tabs.find((tab) => tab.id === aTab.id)?.index ?? -1) > (tabs.find((tab) => tab.id === bTab.id)?.index ?? -1);
      }, { timeout: 10_000 }).toBe(true);
      await waitForPreviewCleared(dashboard);

      // Group header reorder.
      const headerOne = await waitForStableBox(groupHeaderForTitle(dashboard, groupOneTitle));
      const headerTwoBox = await waitForStableBox(groupHeaderForTitle(dashboard, groupTwoTitle));
      await dragWithinPanel(dashboard, headerOne, headerTwoBox.x + headerTwoBox.width / 2, headerTwoBox.y + headerTwoBox.height / 2);
      const groupOneActiveId = `live-group-${groupOneId}`;
      const groupTwoIdStr = `live-group-${groupTwoId}`;
      const groupPreview = await activePlacement(dashboard, 'live', groupOneActiveId);
      if (!groupPreview) throw new Error('Missing group reorder preview');
      expect(groupPreview.container).toBe('root');
      expect(groupPreview.rootOrder.indexOf(groupTwoIdStr)).toBeLessThan(groupPreview.rootOrder.indexOf(groupOneActiveId));
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const [one, two] = await Promise.all([
          groupHeaderForTitle(dashboard, groupOneTitle).boundingBox(),
          groupHeaderForTitle(dashboard, groupTwoTitle).boundingBox(),
        ]);
        return one && two ? two.y < one.y : false;
      }, { timeout: 10_000 }).toBe(true);
      await waitForPreviewCleared(dashboard);

      // Root tab dropped on the zero-gap seam between the two expanded groups.
      const groupTwoRect = await rowRectByTitle(dashboard, 'live', groupTwoTitle);
      const groupOneRect = await rowRectByTitle(dashboard, 'live', groupOneTitle);
      const seamY = (groupTwoRect.bottom + groupOneRect.top) / 2;
      const seamX = groupTwoRect.left + groupTwoRect.width / 2;
      const bBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', bTitle));
      const bActiveId = `live-tab-${bTab.id}`;
      await dragWithinPanel(dashboard, bBox, seamX, seamY);
      const seamPreview = await activePlacement(dashboard, 'live', bActiveId);
      if (!seamPreview) throw new Error('Missing seam preview');
      expect(seamPreview.container).toBe('root');
      expect(seamPreview.rootOrder.indexOf(bActiveId)).toBe(seamPreview.rootOrder.indexOf(groupTwoIdStr) + 1);
      expect(seamPreview.rootOrder.indexOf(bActiveId)).toBe(seamPreview.rootOrder.indexOf(groupOneActiveId) - 1);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        const finalB = tabs.find((tab) => tab.id === bTab.id);
        const finalH2 = tabs.find((tab) => tab.id === h2.id);
        const finalG1 = tabs.find((tab) => tab.id === g1.id);
        if (!finalB || !finalH2 || !finalG1) return false;
        return finalB.groupId === -1 && (finalH2.index ?? 0) < (finalB.index ?? 0) && (finalB.index ?? 0) < (finalG1.index ?? 0);
      }, { timeout: 10_000 }).toBe(true);
    });

    test(`114 (${variant.name}) group border entry and exit work at the smallest gap`, async ({ context, serviceWorker, dashboard }) => {
      await applySettingsAndReload(dashboard, serviceWorker, variant.settings);
      const prefix = `E2E ${variant.name} Border`;
      const g1Title = `${prefix} G1`;
      const g2Title = `${prefix} G2`;
      const r1Title = `${prefix} R1`;
      const r2Title = `${prefix} R2`;
      const groupTitle = `${prefix} Group`;
      for (const title of [g1Title, g2Title, r1Title, r2Title]) await createTabPage(context, title);
      for (const title of [g1Title, g2Title, r1Title, r2Title]) await waitForTitle(dashboard, title);
      const g1 = await chromeTabByTitle(serviceWorker, g1Title);
      const g2 = await chromeTabByTitle(serviceWorker, g2Title);
      const r1 = await chromeTabByTitle(serviceWorker, r1Title);
      const r2 = await chromeTabByTitle(serviceWorker, r2Title);
      if (g1.id === undefined || g2.id === undefined || r1.id === undefined || r2.id === undefined) throw new Error('Missing tab ids');
      const groupId = await groupRealTabs(serviceWorker, [g1.id, g2.id], groupTitle);
      await waitForTitle(dashboard, groupTitle);
      const liveGroupId = `live-group-${groupId}`;

      // Enter at the group bottom border.
      const r2Box = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', r2Title));
      const groupRect = await rowRectByTitle(dashboard, 'live', groupTitle);
      const g2Rect = await tabRectByTitle(dashboard, 'live', g2Title);
      const r2ActiveId = `live-tab-${r2.id}`;
      await dragWithinPanel(dashboard, r2Box, g2Rect.left + g2Rect.width / 2, groupRect.bottom - 1);
      const enterPreview = await activePlacement(dashboard, 'live', r2ActiveId);
      if (!enterPreview) throw new Error('Missing group entry preview');
      expect(enterPreview.container).toBe(liveGroupId);
      expect(enterPreview.index).toBe(2);
      expect(enterPreview.tabCount).toBe(3);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        const finalR2 = tabs.find((tab) => tab.id === r2.id);
        const finalG1 = tabs.find((tab) => tab.id === g1.id);
        const finalG2 = tabs.find((tab) => tab.id === g2.id);
        if (!finalR2 || !finalG1 || !finalG2) return null;
        return {
          groupId: finalR2.groupId === groupId,
          order: [finalG1.index, finalG2.index, finalR2.index].join(','),
          ascending: (finalG1.index ?? 0) < (finalG2.index ?? 0) && (finalG2.index ?? 0) < (finalR2.index ?? 0),
        };
      }, { timeout: 10_000 }).toEqual({ groupId: true, order: expect.any(String), ascending: true });
      await waitForPreviewCleared(dashboard);

      // Exit 1px below the group bottom border.
      const r2InGroupBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', r2Title));
      const groupAfterRect = await rowRectByTitle(dashboard, 'live', groupTitle);
      const g2AfterRect = await tabRectByTitle(dashboard, 'live', g2Title);
      await dragWithinPanel(dashboard, r2InGroupBox, g2AfterRect.left + g2AfterRect.width / 2, groupAfterRect.bottom + 1);
      const exitPreview = await activePlacement(dashboard, 'live', r2ActiveId);
      if (!exitPreview) throw new Error('Missing group exit preview');
      expect(exitPreview.container).toBe('root');
      expect(exitPreview.rootOrder.indexOf(r2ActiveId)).toBe(exitPreview.rootOrder.indexOf(liveGroupId) + 1);
      expect(exitPreview.rootOrder[exitPreview.rootOrder.indexOf(r2ActiveId) + 1]).toBe(`live-tab-${r1.id}`);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        const finalR2 = tabs.find((tab) => tab.id === r2.id);
        const finalG2 = tabs.find((tab) => tab.id === g2.id);
        const finalR1 = tabs.find((tab) => tab.id === r1.id);
        if (!finalR2 || !finalG2 || !finalR1) return false;
        return finalR2.groupId === -1 && (finalG2.index ?? 0) < (finalR2.index ?? 0) && (finalR2.index ?? 0) < (finalR1.index ?? 0);
      }, { timeout: 10_000 }).toBe(true);
    });

    test(`115 (${variant.name}) cross-panel drags target root and group slots in both directions`, async ({ context, serviceWorker, dashboard }) => {
      const prefix = `E2E ${variant.name} Cross`;
      const vaultGroupId = 'vault-var-g';
      const vaultLooseId = 'vault-var-loose';
      const vaultGroupTitle = `${prefix} Vault Group`;
      const vaultLooseTitle = `${prefix} Vault Loose`;
      const v1Title = `${prefix} V1`;
      const v2Title = `${prefix} V2`;
      await routeHtmlPage(context, 'https://var-v1.test/', v1Title);
      await seedLocalVault(serviceWorker, [
        makeVaultGroup(vaultGroupId, vaultGroupTitle, [
          makeVaultTab('vault-var-v1', v1Title, 'https://var-v1.test/'),
          makeVaultTab('vault-var-v2', v2Title, 'https://var-v2.test/'),
        ]),
        makeVaultTab(vaultLooseId, vaultLooseTitle, 'https://var-loose.test/'),
      ], variant.settings);
      await dashboard.reload();
      await dashboard.waitForLoadState('domcontentloaded');
      await expect(dashboard.locator('#vault-dropzone').getByText(vaultLooseTitle, { exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(dashboard.locator('#vault-dropzone').getByText(v2Title, { exact: true })).toBeVisible({ timeout: 10_000 });

      const lg1Title = `${prefix} LG1`;
      const lg2Title = `${prefix} LG2`;
      const s1Title = `${prefix} S1`;
      const s2Title = `${prefix} S2`;
      const liveGroupTitle = `${prefix} Live Group`;
      for (const title of [lg1Title, lg2Title, s1Title, s2Title]) await createTabPage(context, title);
      for (const title of [lg1Title, lg2Title, s1Title, s2Title]) await waitForTitle(dashboard, title);
      const lg1 = await chromeTabByTitle(serviceWorker, lg1Title);
      const lg2 = await chromeTabByTitle(serviceWorker, lg2Title);
      const s1 = await chromeTabByTitle(serviceWorker, s1Title);
      const s2 = await chromeTabByTitle(serviceWorker, s2Title);
      if (lg1.id === undefined || lg2.id === undefined || s1.id === undefined || s2.id === undefined) throw new Error('Missing tab ids');
      const liveGroupNum = await groupRealTabs(serviceWorker, [lg1.id, lg2.id], liveGroupTitle);
      await waitForTitle(dashboard, liveGroupTitle);
      const liveGroupId = `live-group-${liveGroupNum}`;

      // Live -> vault root slot between the vault group and the loose tab.
      const looseRow = await rowRectByTitle(dashboard, 'vault', vaultLooseTitle);
      const vaultX = await panelCenterX(dashboard, 'vault');
      const s1Box = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', s1Title));
      const s1ActiveId = `live-tab-${s1.id}`;
      await dragAcrossPanels(dashboard, s1Box, vaultX, looseRow.top + Math.min(2, looseRow.height / 3));
      const toVault = await activePlacement(dashboard, 'vault', s1ActiveId);
      if (!toVault) throw new Error('Missing vault root preview');
      expect(toVault.container).toBe('root');
      expect(toVault.index).toBe(1);
      expect(toVault.rootOrder).toEqual([vaultGroupId, s1ActiveId, vaultLooseId]);
      expect((await activePlacement(dashboard, 'live', s1ActiveId))?.inPanel).toBe(false);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
        return (items ?? []).map((item) => item.title).join(',');
      }, { timeout: 10_000 }).toBe(`${vaultGroupTitle},${s1Title},${vaultLooseTitle}`);
      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        return !tabs.some((tab) => tab.id === s1.id);
      }, { timeout: 10_000 }).toBe(true);
      await waitForPreviewCleared(dashboard);

      // Live -> vault expanded group slot.
      const v2Rect = await tabRectByTitle(dashboard, 'vault', v2Title);
      const s2Box = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', s2Title));
      const s2ActiveId = `live-tab-${s2.id}`;
      await dragAcrossPanels(dashboard, s2Box, v2Rect.left + v2Rect.width / 2, v2Rect.top + Math.min(2, v2Rect.height / 3));
      const toVaultGroup = await activePlacement(dashboard, 'vault', s2ActiveId);
      if (!toVaultGroup) throw new Error('Missing vault group preview');
      expect(toVaultGroup.container).toBe(vaultGroupId);
      expect(toVaultGroup.index).toBe(1);
      expect(toVaultGroup.tabCount).toBe(3);
      expect(toVaultGroup.rootOrder).toHaveLength(3);
      expect(toVaultGroup.rootOrder[0]).toBe(vaultGroupId);
      expect(toVaultGroup.rootOrder[2]).toBe(vaultLooseId);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const items = await readLocalStorage<Array<{ id?: string; tabs?: Array<{ title?: string }> }>>(serviceWorker, 'vault_local');
        const root = items ?? [];
        const group = root.find((item) => item.id === vaultGroupId);
        return {
          count: root.length,
          first: root[0]?.id,
          last: root[2]?.id,
          tabs: (group?.tabs ?? []).map((tab) => tab.title).join(','),
        };
      }, { timeout: 10_000 }).toEqual({ count: 3, first: vaultGroupId, last: vaultLooseId, tabs: `${v1Title},${s2Title},${v2Title}` });
      await waitForPreviewCleared(dashboard);

      // Vault -> live root slot before the live group (its header area).
      const liveGroupRect = await rowRectByTitle(dashboard, 'live', liveGroupTitle);
      const liveX = await panelCenterX(dashboard, 'live');
      const looseCardBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#vault-dropzone', vaultLooseTitle));
      const liveOrderBefore = await rootOrder(dashboard, 'live');
      await dragAcrossPanels(dashboard, looseCardBox, liveX, liveGroupRect.top + 2);
      const toLive = await activePlacement(dashboard, 'live', vaultLooseId);
      if (!toLive) throw new Error('Missing live root preview');
      expect(toLive.container).toBe('root');
      expect(toLive.index).toBe(liveOrderBefore.indexOf(liveGroupId));
      expect(toLive.rootOrder).toEqual([liveOrderBefore[0], liveOrderBefore[1], vaultLooseId, liveGroupId]);
      expect((await activePlacement(dashboard, 'vault', vaultLooseId))?.inPanel).toBe(false);
      await dashboard.mouse.up();
      const restoredLoose = await waitForTab(serviceWorker, (tab) => tab.url === 'https://var-loose.test/', 'restored vault loose tab not found');
      expect(restoredLoose.groupId).toBe(-1);
      expect(restoredLoose.index).toBe(liveOrderBefore.indexOf(liveGroupId));
      await expect.poll(async () => {
        const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
        return (items ?? []).map((item) => item.title).join(',');
      }, { timeout: 10_000 }).toBe(`${vaultGroupTitle},${s1Title}`);
      await waitForPreviewCleared(dashboard);

      // Vault group tab -> live expanded group slot.
      const lg2Rect = await tabRectByTitle(dashboard, 'live', lg2Title);
      const v1Box = await waitForStableBox(cardForTitleInPanel(dashboard, '#vault-dropzone', v1Title));
      const liveOrderGroup = await rootOrder(dashboard, 'live');
      await dragAcrossPanels(dashboard, v1Box, liveX, lg2Rect.top + Math.min(2, lg2Rect.height / 3));
      const toLiveGroup = await activePlacement(dashboard, 'live', 'vault-var-v1');
      if (!toLiveGroup) throw new Error('Missing live group preview');
      expect(toLiveGroup.container).toBe(liveGroupId);
      expect(toLiveGroup.index).toBe(1);
      expect(toLiveGroup.tabCount).toBe(3);
      expect(toLiveGroup.rootOrder).toEqual(liveOrderGroup);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        return serviceWorker.evaluate(async () => {
          const tabs = await chrome.tabs.query({});
          const restored = tabs.find((tab) => tab.url === 'https://var-v1.test/');
          const lg1Tab = tabs.find((tab) => tab.title === 'E2E gap0-minified Cross LG1' || tab.title === 'E2E gap0-compact Cross LG1');
          const lg2Tab = tabs.find((tab) => tab.title === 'E2E gap0-minified Cross LG2' || tab.title === 'E2E gap0-compact Cross LG2');
          if (!restored || !lg1Tab || !lg2Tab) return null;
          const sorted = [...tabs].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
          return {
            sameGroup: restored.groupId !== -1 && restored.groupId === lg1Tab.groupId && restored.groupId === lg2Tab.groupId,
            order: sorted
              .filter((tab) => tab.groupId === restored.groupId && restored.groupId !== -1)
              .map((tab) => (tab.id === restored.id ? 'restored' : tab.title === lg1Tab.title ? 'LG1' : 'LG2'))
              .join(','),
            indexBetween: (lg1Tab.index ?? 0) < (restored.index ?? 0) && (restored.index ?? 0) < (lg2Tab.index ?? 0),
          };
        });
      }, { timeout: 10_000 }).toEqual({ sameGroup: true, order: 'LG1,restored,LG2', indexBetween: true });
      await expect.poll(async () => {
        const items = await readLocalStorage<Array<{ title?: string; tabs?: Array<{ id?: string }> }>>(serviceWorker, 'vault_local');
        const firstTabs = (items?.[0]?.tabs ?? []).map((tab) => tab.id ?? '');
        return {
          titles: (items ?? []).map((item) => item.title),
          firstTabsCount: firstTabs.length,
          insertedTab: firstTabs[0]?.startsWith('vault-live-tab-') ?? false,
          lastTab: firstTabs[firstTabs.length - 1],
        };
      }, { timeout: 10_000 }).toEqual({ titles: [vaultGroupTitle, s1Title], firstTabsCount: 2, insertedTab: true, lastTab: 'vault-var-v2' });
      await waitForPreviewCleared(dashboard);
    });

    test(`116 (${variant.name}) live group header dropped on the vault lands at the hovered root slot and undo restores it`, async ({ context, serviceWorker, dashboard }) => {
      const prefix = `E2E ${variant.name} Header`;
      const vaultGroupId = 'vault-varh-g';
      const vaultLooseId = 'vault-varh-loose';
      const vaultGroupTitle = `${prefix} Vault Group`;
      const vaultLooseTitle = `${prefix} Vault Loose`;
      const vaultV1Title = `${prefix} Vault V1`;
      await seedLocalVault(serviceWorker, [
        makeVaultGroup(vaultGroupId, vaultGroupTitle, [
          makeVaultTab('vault-varh-v1', vaultV1Title, 'https://varh-v1.test/'),
        ]),
        makeVaultTab(vaultLooseId, vaultLooseTitle, 'https://varh-loose.test/'),
      ], variant.settings);
      await dashboard.reload();
      await dashboard.waitForLoadState('domcontentloaded');
      await expect(dashboard.locator('#vault-dropzone').getByText(vaultLooseTitle, { exact: true })).toBeVisible({ timeout: 10_000 });

      const l1Title = `${prefix} L1`;
      const l2Title = `${prefix} L2`;
      const liveGroupTitle = `${prefix} Live Group`;
      const l1Page = await createTabPage(context, l1Title);
      const l2Page = await createTabPage(context, l2Title);
      const l1Url = l1Page.url();
      const l2Url = l2Page.url();
      for (const title of [l1Title, l2Title]) await waitForTitle(dashboard, title);
      const l1 = await chromeTabByTitle(serviceWorker, l1Title);
      const l2 = await chromeTabByTitle(serviceWorker, l2Title);
      if (l1.id === undefined || l2.id === undefined) throw new Error('Missing live tab ids');
      const liveGroupNum = await groupRealTabs(serviceWorker, [l1.id, l2.id], liveGroupTitle);
      await waitForTitle(dashboard, liveGroupTitle);
      const liveGroupId = `live-group-${liveGroupNum}`;

      const looseRow = await rowRectByTitle(dashboard, 'vault', vaultLooseTitle);
      const vaultX = await panelCenterX(dashboard, 'vault');
      const headerBox = await waitForStableBox(groupHeaderForTitle(dashboard, liveGroupTitle));
      await dragAcrossPanels(dashboard, headerBox, vaultX, looseRow.top + Math.min(2, looseRow.height / 3));
      const preview = await activePlacement(dashboard, 'vault', liveGroupId);
      if (!preview) throw new Error('Missing vault header preview');
      expect(preview.container).toBe('root');
      expect(preview.index).toBe(1);
      expect(preview.tabCount).toBe(2);
      expect(preview.rootOrder).toEqual([vaultGroupId, liveGroupId, vaultLooseId]);
      expect((await activePlacement(dashboard, 'live', liveGroupId))?.inPanel).toBe(false);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
        return (items ?? []).map((item) => item.title).join(',');
      }, { timeout: 10_000 }).toBe(`${vaultGroupTitle},${liveGroupTitle},${vaultLooseTitle}`);
      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        return !tabs.some((tab) => tab.id === l1.id || tab.id === l2.id);
      }, { timeout: 10_000 }).toBe(true);
      await waitForPreviewCleared(dashboard);

      const undoButton = dashboard.getByTestId('sidebar-undo');
      await expect(undoButton).toBeEnabled({ timeout: 10_000 });
      await undoButton.click();
      await expect.poll(async () => {
        const items = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
        return (items ?? []).map((item) => item.id).join(',');
      }, { timeout: 10_000 }).toBe(`${vaultGroupId},${vaultLooseId}`);
      await expect.poll(async () => {
        return serviceWorker.evaluate(async ({ url1, url2 }) => {
          const tabs = await chrome.tabs.query({});
          const one = tabs.find((tab) => tab.url === url1);
          const two = tabs.find((tab) => tab.url === url2);
          if (!one || !two) return null;
          if (one.groupId === -1 || one.groupId !== two.groupId) return null;
          const group = await chrome.tabGroups.get(one.groupId);
          return { title: group.title, order: [one.index, two.index].join(',') };
        }, { url1: l1Url, url2: l2Url });
      }, { timeout: 15_000 }).toEqual({ title: liveGroupTitle, order: expect.any(String) });
    });
    test(`118 (${variant.name}) collapsed groups keep root slots for local and cross-panel drags`, async ({ context, serviceWorker, dashboard }) => {
      const prefix = `E2E ${variant.name} Collapsed`;
      const vaultGroupId = 'vault-coll-g';
      const vaultGroupTitle = `${prefix} Vault Group`;
      const vc1Title = `${prefix} VC1`;
      const vc2Title = `${prefix} VC2`;
      const vaultLooseId = 'vault-coll-loose';
      const vaultLooseTitle = `${prefix} Vault Loose`;
      await routeHtmlPage(context, 'https://coll-vc1.test/', vc1Title);
      const vaultGroup = {
        ...makeVaultGroup(vaultGroupId, vaultGroupTitle, [
          makeVaultTab('vault-coll-vc1', vc1Title, 'https://coll-vc1.test/'),
          makeVaultTab('vault-coll-vc2', vc2Title, 'https://coll-vc2.test/'),
        ]),
        collapsed: true,
      };
      await seedLocalVault(serviceWorker, [
        vaultGroup,
        makeVaultTab(vaultLooseId, vaultLooseTitle, 'https://coll-loose.test/'),
      ], variant.settings);

      const g1Title = `${prefix} G1`;
      const g2Title = `${prefix} G2`;
      const l1Title = `${prefix} L1`;
      const l2Title = `${prefix} L2`;
      const liveGroupTitle = `${prefix} Live Group`;
      for (const title of [g1Title, g2Title, l1Title, l2Title]) await createTabPage(context, title);
      for (const title of [g1Title, g2Title, l1Title, l2Title]) await waitForTitle(dashboard, title);
      const g1 = await chromeTabByTitle(serviceWorker, g1Title);
      const g2 = await chromeTabByTitle(serviceWorker, g2Title);
      const l1 = await chromeTabByTitle(serviceWorker, l1Title);
      const l2 = await chromeTabByTitle(serviceWorker, l2Title);
      if (g1.id === undefined || g2.id === undefined || l1.id === undefined || l2.id === undefined) throw new Error('Missing tab ids');
      const liveGroupNum = await groupRealTabs(serviceWorker, [g1.id, g2.id], liveGroupTitle);
      await serviceWorker.evaluate(async (id) => {
        await chrome.tabGroups.update(id, { collapsed: true });
      }, liveGroupNum);
      await dashboard.reload();
      await dashboard.waitForLoadState('domcontentloaded');
      await expect(dashboard.locator('#vault-dropzone').getByText(vaultLooseTitle, { exact: true })).toBeVisible({ timeout: 10_000 });
      await waitForTitle(dashboard, vaultGroupTitle);
      await waitForTitle(dashboard, liveGroupTitle);
      await expect(dashboard.locator('#live-dropzone').getByText(g1Title, { exact: true })).toHaveCount(0);
      await expect(dashboard.locator('#vault-dropzone').getByText(vc1Title, { exact: true })).toHaveCount(0);

      // Vault loose tab -> live collapsed group: root slot before the group.
      const liveGroupRect = await rowRectByTitle(dashboard, 'live', liveGroupTitle);
      const liveX = await panelCenterX(dashboard, 'live');
      const looseBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#vault-dropzone', vaultLooseTitle));
      const liveOrderBefore = await rootOrder(dashboard, 'live');
      const groupSlot = liveOrderBefore.indexOf(`live-group-${liveGroupNum}`);
      expect(groupSlot).toBeGreaterThanOrEqual(1);
      await dragAcrossPanels(dashboard, looseBox, liveX, liveGroupRect.top + liveGroupRect.height * 0.25);
      const toLivePreview = await activePlacement(dashboard, 'live', vaultLooseId);
      if (!toLivePreview) throw new Error('Missing collapsed live group preview');
      expect(toLivePreview.container).toBe('root');
      expect(toLivePreview.index).toBe(groupSlot);
      expect(toLivePreview.rootOrder).toEqual([
        ...liveOrderBefore.slice(0, groupSlot),
        vaultLooseId,
        ...liveOrderBefore.slice(groupSlot),
      ]);
      expect((await activePlacement(dashboard, 'vault', vaultLooseId))?.inPanel).toBe(false);
      await dashboard.mouse.up();
      const restored = await waitForTab(serviceWorker, (tab) => tab.url === 'https://coll-loose.test/', 'restored collapsed-target tab not found');
      expect(restored.groupId).toBe(-1);
      expect(restored.index).toBe(groupSlot);
      const liveGroupState = await serviceWorker.evaluate(async (id) => {
        const tabs = await chrome.tabs.query({});
        const group = (await chrome.tabGroups.query({})).find((entry) => entry.id === id);
        return group
          ? {
              collapsed: group.collapsed,
              title: group.title,
              tabs: tabs.filter((tab) => tab.groupId === id).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((tab) => tab.id),
            }
          : null;
      }, liveGroupNum);
      expect(liveGroupState).toEqual({ collapsed: true, title: liveGroupTitle, tabs: [g1.id, g2.id] });
      await expect.poll(async () => {
        const items = await readLocalStorage<Array<{ id?: string; collapsed?: boolean; tabs?: Array<{ id?: string }> }>>(serviceWorker, 'vault_local');
        const group = items?.find((item) => item.id === vaultGroupId);
        return { root: (items ?? []).map((item) => item.id).join(','), collapsed: group?.collapsed, tabs: (group?.tabs ?? []).map((tab) => tab.id).join(',') };
      }, { timeout: 10_000 }).toEqual({ root: vaultGroupId, collapsed: true, tabs: 'vault-coll-vc1,vault-coll-vc2' });
      await waitForPreviewCleared(dashboard);

      // Live root tab -> vault collapsed group: root slot before the group, not inside it.
      const vaultGroupRect = await rowRectByTitle(dashboard, 'vault', vaultGroupTitle);
      const vaultX = await panelCenterX(dashboard, 'vault');
      const l1Box = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', l1Title));
      const l1ActiveId = `live-tab-${l1.id}`;
      const liveOrderNow = await rootOrder(dashboard, 'live');
      await dragAcrossPanels(dashboard, l1Box, vaultX, vaultGroupRect.top + vaultGroupRect.height * 0.25);
      const toVaultPreview = await activePlacement(dashboard, 'vault', l1ActiveId);
      if (!toVaultPreview) throw new Error('Missing collapsed vault group preview');
      expect(toVaultPreview.container).toBe('root');
      expect(toVaultPreview.index).toBe(0);
      expect(toVaultPreview.rootOrder).toEqual([l1ActiveId, vaultGroupId]);
      expect((await activePlacement(dashboard, 'live', l1ActiveId))?.inPanel).toBe(false);
      await dashboard.mouse.up();
      await expect.poll(async () => {
        const items = await readLocalStorage<Array<{ id?: string; title?: string; collapsed?: boolean; tabs?: Array<{ id?: string }> }>>(serviceWorker, 'vault_local');
        const group = items?.find((item) => item.id === vaultGroupId);
        return {
          rootTitles: (items ?? []).map((item) => item.title).join(','),
          groupCollapsed: group?.collapsed,
          groupTabs: (group?.tabs ?? []).map((tab) => tab.id).join(','),
        };
      }, { timeout: 10_000 }).toEqual({ rootTitles: `${l1Title},${vaultGroupTitle}`, groupCollapsed: true, groupTabs: 'vault-coll-vc1,vault-coll-vc2' });
      await expect.poll(async () => {
        const tabs = await getChromeTabs(serviceWorker);
        return !tabs.some((tab) => tab.id === l1.id);
      }, { timeout: 10_000 }).toBe(true);
      const liveStructure = await serviceWorker.evaluate(async ({ groupId, l1Id }) => {
        const tabs = await chrome.tabs.query({});
        const group = (await chrome.tabGroups.query({})).find((entry) => entry.id === groupId);
        return {
          collapsed: group?.collapsed,
          liveOrder: tabs.filter((tab) => tab.id !== l1Id).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((tab) => tab.id),
        };
      }, { groupId: liveGroupNum, l1Id: l1.id });
      expect(liveStructure.collapsed).toBe(true);
      expect(liveStructure.liveOrder).not.toContain(l1.id);
      expect(liveStructure.liveOrder.indexOf(g1.id)).toBeLessThanOrEqual(liveStructure.liveOrder.indexOf(g2.id));
      expect(liveOrderNow).toContain(l1ActiveId);
    });
  }

  test('117 extreme layout settings keep drag targeting and drops correct', async ({ context, serviceWorker, dashboard }) => {
    const extremeSettings = {
      tabGap: 0,
      groupTabGap: 0,
      tabDensity: 'minified',
      compactGroupHeaders: true,
      tabPaddingTop: 0,
      tabPaddingBottom: 0,
      tabPaddingLeft: 2,
      tabPaddingRight: 2,
      groupTabPaddingX: 32,
      groupTabPaddingTop: 16,
      groupTabPaddingBottom: 16,
      groupHeaderPaddingTop: 4,
      groupHeaderPaddingBottom: 12,
      groupHeaderPaddingLeft: 16,
      groupHeaderPaddingRight: 4,
      groupHeaderGap: 24,
      groupBorderWidth: 6,
      tabBorderWidth: 4,
      panelListPaddingX: 32,
      panelListPaddingTop: 24,
      panelListPaddingBottom: 24,
      dropzonePadding: 80,
    };
    const vaultGroupId = 'vault-ext-g';
    const vaultLooseId = 'vault-ext-loose';
    const vaultGroupTitle = 'E2E Ext Vault Group';
    const v1Title = 'E2E Ext V1';
    const v2Title = 'E2E Ext V2';
    await seedLocalVault(serviceWorker, [
      makeVaultGroup(vaultGroupId, vaultGroupTitle, [
        makeVaultTab('vault-ext-v1', v1Title, 'https://ext-v1.test/'),
        makeVaultTab('vault-ext-v2', v2Title, 'https://ext-v2.test/'),
      ]),
      makeVaultTab(vaultLooseId, 'E2E Ext Loose', 'https://ext-loose.test/'),
    ], extremeSettings);
    await dashboard.reload();
    await dashboard.waitForLoadState('domcontentloaded');
    await expect(dashboard.locator('#vault-dropzone').getByText(v2Title, { exact: true })).toBeVisible({ timeout: 10_000 });

    const g1Title = 'E2E Ext G1';
    const g2Title = 'E2E Ext G2';
    const s1Title = 'E2E Ext S1';
    const s2Title = 'E2E Ext S2';
    const liveGroupTitle = 'E2E Ext Live Group';
    for (const title of [g1Title, g2Title, s1Title, s2Title]) await createTabPage(context, title);
    for (const title of [g1Title, g2Title, s1Title, s2Title]) await waitForTitle(dashboard, title);
    const g1 = await chromeTabByTitle(serviceWorker, g1Title);
    const g2 = await chromeTabByTitle(serviceWorker, g2Title);
    const s1 = await chromeTabByTitle(serviceWorker, s1Title);
    const s2 = await chromeTabByTitle(serviceWorker, s2Title);
    if (g1.id === undefined || g2.id === undefined || s1.id === undefined || s2.id === undefined) throw new Error('Missing tab ids');
    const liveGroupNum = await groupRealTabs(serviceWorker, [g1.id, g2.id], liveGroupTitle);
    await waitForTitle(dashboard, liveGroupTitle);
    const liveGroupId = `live-group-${liveGroupNum}`;

    // Enter at the group bottom border with thick borders and padding.
    const s2Box = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', s2Title));
    const groupRect = await rowRectByTitle(dashboard, 'live', liveGroupTitle);
    const g2Rect = await tabRectByTitle(dashboard, 'live', g2Title);
    const s2ActiveId = `live-tab-${s2.id}`;
    await dragWithinPanel(dashboard, s2Box, g2Rect.left + g2Rect.width / 2, groupRect.bottom - 1);
    const enterPreview = await activePlacement(dashboard, 'live', s2ActiveId);
    if (!enterPreview) throw new Error('Missing extreme group entry preview');
    expect(enterPreview.container).toBe(liveGroupId);
    expect(enterPreview.index).toBe(2);
    expect(enterPreview.tabCount).toBe(3);
    await dashboard.mouse.up();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const finalS2 = tabs.find((tab) => tab.id === s2.id);
      const finalG1 = tabs.find((tab) => tab.id === g1.id);
      const finalG2 = tabs.find((tab) => tab.id === g2.id);
      if (!finalS2 || !finalG1 || !finalG2) return false;
      return finalS2.groupId === liveGroupNum && (finalG1.index ?? 0) < (finalG2.index ?? 0) && (finalG2.index ?? 0) < (finalS2.index ?? 0);
    }, { timeout: 10_000 }).toBe(true);
    await waitForPreviewCleared(dashboard);

    // Live -> vault expanded group with thick padding and borders.
    const v2Rect = await tabRectByTitle(dashboard, 'vault', v2Title);
    const s1Box = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', s1Title));
    const s1ActiveId = `live-tab-${s1.id}`;
    await dragAcrossPanels(dashboard, s1Box, v2Rect.left + v2Rect.width / 2, v2Rect.top + Math.min(2, v2Rect.height / 3));
    const vaultPreview = await activePlacement(dashboard, 'vault', s1ActiveId);
    if (!vaultPreview) throw new Error('Missing extreme vault group preview');
    expect(vaultPreview.container).toBe(vaultGroupId);
    expect(vaultPreview.index).toBe(1);
    expect(vaultPreview.tabCount).toBe(3);
    expect(vaultPreview.rootOrder).toEqual([vaultGroupId, vaultLooseId]);
    await dashboard.mouse.up();
    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string; tabs?: Array<{ title?: string }> }>>(serviceWorker, 'vault_local');
      const group = items?.find((item) => item.id === vaultGroupId);
      return (group?.tabs ?? []).map((tab) => tab.title).join(',');
    }, { timeout: 10_000 }).toBe(`${v1Title},${s1Title},${v2Title}`);
    await waitForPreviewCleared(dashboard);

    // Vault -> live before the first root row with large panel padding.
    const liveRows = await rowRects(dashboard, 'live');
    const firstRow = liveRows[0];
    if (!firstRow) throw new Error('Missing first live row');
    const liveX = firstRow.left + firstRow.width / 2;
    const looseBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#vault-dropzone', 'E2E Ext Loose'));
    const orderBefore = await rootOrder(dashboard, 'live');
    await dragAcrossPanels(dashboard, looseBox, liveX, firstRow.top + Math.min(2, firstRow.height / 3));
    const livePreview = await activePlacement(dashboard, 'live', vaultLooseId);
    if (!livePreview) throw new Error('Missing extreme live root preview');
    expect(livePreview.container).toBe('root');
    expect(livePreview.index).toBe(0);
    expect(livePreview.rootOrder).toEqual([vaultLooseId, ...orderBefore]);
    await dashboard.mouse.up();
    const restored = await waitForTab(serviceWorker, (tab) => tab.url === 'https://ext-loose.test/', 'restored extreme vault tab not found');
    expect(restored.groupId).toBe(-1);
    expect(restored.index).toBe(0);
    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ id?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.id).join(',');
    }, { timeout: 10_000 }).toBe(vaultGroupId);
  });

  test('119 exiting the last tab of a single-tab group dissolves it and undo restores the group', async ({ context, serviceWorker, dashboard }) => {
    const bTitle = 'E2E Solo Exit B';
    const cTitle = 'E2E Solo Exit C';
    const soloTitle = 'E2E Solo Exit Solo';
    const groupTitle = 'E2E Solo Exit Group';
    for (const title of [soloTitle, bTitle, cTitle]) await createTabPage(context, title);
    for (const title of [soloTitle, bTitle, cTitle]) await waitForTitle(dashboard, title);
    const bTab = await chromeTabByTitle(serviceWorker, bTitle);
    const cTab = await chromeTabByTitle(serviceWorker, cTitle);
    const soloTab = await chromeTabByTitle(serviceWorker, soloTitle);
    if (bTab.id === undefined || cTab.id === undefined || soloTab.id === undefined) throw new Error('Missing tab ids');
    const soloGroupId = await groupRealTabs(serviceWorker, [soloTab.id], groupTitle);
    await waitForTitle(dashboard, groupTitle);

    const soloBox = await waitForStableBox(cardForTitleInPanel(dashboard, '#live-dropzone', soloTitle));
    const bRect = await tabRectByTitle(dashboard, 'live', bTitle);
    const soloActiveId = `live-tab-${soloTab.id}`;
    const bId = `live-tab-${bTab.id}`;
    const cId = `live-tab-${cTab.id}`;
    await dragWithinPanel(dashboard, soloBox, bRect.left + bRect.width / 2, bRect.top + bRect.height * 0.75);
    const exitPreview = await activePlacement(dashboard, 'live', soloActiveId);
    if (!exitPreview) throw new Error('Missing single-tab group exit preview');
    expect(exitPreview.container).toBe('root');
    expect(exitPreview.rootOrder.indexOf(soloActiveId)).toBe(exitPreview.rootOrder.indexOf(bId) + 1);
    expect(exitPreview.rootOrder.indexOf(soloActiveId)).toBe(exitPreview.rootOrder.indexOf(cId) - 1);
    await dashboard.mouse.up();
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      const finalSolo = tabs.find((tab) => tab.id === soloTab.id);
      const finalB = tabs.find((tab) => tab.id === bTab.id);
      const finalC = tabs.find((tab) => tab.id === cTab.id);
      if (!finalSolo || !finalB || !finalC) return null;
      return {
        groupId: finalSolo.groupId,
        bGroupId: finalB.groupId,
        ascending: (finalB.index ?? 0) < (finalSolo.index ?? 0) && (finalSolo.index ?? 0) < (finalC.index ?? 0),
      };
    }, { timeout: 10_000 }).toEqual({ groupId: -1, bGroupId: -1, ascending: true });
    await expect.poll(async () => {
      const groups = await serviceWorker.evaluate(async () => chrome.tabGroups.query({}));
      return groups.some((group) => group.id === soloGroupId);
    }, { timeout: 10_000 }).toBe(false);
    await expect(dashboard.getByText(groupTitle, { exact: true })).toHaveCount(0);
    await waitForPreviewCleared(dashboard);

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();
    await expect.poll(async () => {
      const state = await serviceWorker.evaluate(async ({ soloId, bId: bTabId }) => {
        const tabs = await chrome.tabs.query({});
        const solo = tabs.find((tab) => tab.id === soloId);
        const b = tabs.find((tab) => tab.id === bTabId);
        if (!solo || !b) return null;
        let group: chrome.tabGroups.TabGroup | null = null;
        if (solo.groupId !== -1) {
          group = await chrome.tabGroups.get(solo.groupId).catch(() => null);
        }
        return {
          grouped: solo.groupId !== -1 && group !== null,
          title: group?.title ?? null,
          beforeB: (solo.index ?? 0) < (b.index ?? 0),
          bUngrouped: b.groupId === -1,
        };
      }, { soloId: soloTab.id, bId: bTab.id });
      return state;
    }, { timeout: 10_000 }).toEqual({ grouped: true, title: groupTitle, beforeB: true, bUngrouped: true });
    await waitForTitle(dashboard, groupTitle);

    // Redo after the recreated group uses the remapped group id.
    const redoButton = dashboard.getByTestId('sidebar-redo');
    await expect(redoButton).toBeEnabled({ timeout: 10_000 });
    await redoButton.click();
    await expect.poll(async () => {
      const state = await serviceWorker.evaluate(async ({ soloId, bId: bTabId, cId: cTabId }) => {
        const tabs = await chrome.tabs.query({});
        const solo = tabs.find((tab) => tab.id === soloId);
        const b = tabs.find((tab) => tab.id === bTabId);
        const c = tabs.find((tab) => tab.id === cTabId);
        if (!solo || !b || !c) return null;
        const groups = await chrome.tabGroups.query({});
        return {
          ungrouped: solo.groupId === -1,
          between: (b.index ?? 0) < (solo.index ?? 0) && (solo.index ?? 0) < (c.index ?? 0),
          groupGone: !groups.some((group) => group.title === 'E2E Solo Exit Group'),
        };
      }, { soloId: soloTab.id, bId: bTab.id, cId: cTab.id });
      return state;
    }, { timeout: 10_000 }).toEqual({ ungrouped: true, between: true, groupGone: true });
  });

  test('120 keyboard drag across panels drops at the hovered vault slot and undo restores it', async ({ context, serviceWorker, dashboard }) => {
    const v1Title = 'E2E Keyboard Cross V1';
    const v2Title = 'E2E Keyboard Cross V2';
    const aTitle = 'E2E Keyboard Cross A';
    const bTitle = 'E2E Keyboard Cross B';
    await seedLocalVault(serviceWorker, [
      makeVaultTab('vault-kb-cross-1', v1Title, 'https://kb-cross-v1.test/'),
      makeVaultTab('vault-kb-cross-2', v2Title, 'https://kb-cross-v2.test/'),
    ], { vaultSyncEnabled: false, tabGap: 8 });
    const aPage = await createTabPage(context, aTitle);
    const aUrl = aPage.url();
    await createTabPage(context, bTitle);
    for (const title of [aTitle, bTitle]) await waitForTitle(dashboard, title);
    await waitForTitle(dashboard, v1Title);
    await waitForTitle(dashboard, v2Title);
    const aTab = await chromeTabByTitle(serviceWorker, aTitle);
    const bTab = await chromeTabByTitle(serviceWorker, bTitle);
    if (aTab.id === undefined || bTab.id === undefined) throw new Error('Missing tab ids');

    const card = cardForTitle(dashboard, aTitle);
    await waitForStableBox(card);
    await card.focus();
    expect(await card.evaluate((el) => document.activeElement === el)).toBe(true);
    await dashboard.keyboard.press('Space');
    await dashboard.waitForTimeout(200);
    await dashboard.keyboard.press('ArrowRight');
    await dashboard.waitForTimeout(300);
    await dashboard.keyboard.press('Space');

    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.title).join(',');
    }, { timeout: 10_000 }).toBe(`${v1Title},${aTitle},${v2Title}`);
    await expect.poll(async () => {
      const tabs = await getChromeTabs(serviceWorker);
      return !tabs.some((tab) => tab.id === aTab.id);
    }, { timeout: 10_000 }).toBe(true);
    const tabsAfter = await getChromeTabs(serviceWorker);
    expect(tabsAfter.find((tab) => tab.id === bTab.id)?.groupId).toBe(-1);
    await waitForPreviewCleared(dashboard);

    const undoButton = dashboard.getByTestId('sidebar-undo');
    await expect(undoButton).toBeEnabled({ timeout: 10_000 });
    await undoButton.click();
    await expect.poll(async () => {
      const items = await readLocalStorage<Array<{ title?: string }>>(serviceWorker, 'vault_local');
      return (items ?? []).map((item) => item.title).join(',');
    }, { timeout: 10_000 }).toBe(`${v1Title},${v2Title}`);
    await expect.poll(async () => {
      return serviceWorker.evaluate(async (url) => {
        const tabs = await chrome.tabs.query({});
        const restored = tabs.find((tab) => tab.url === url);
        const b = tabs.find((tab) => tab.title === 'E2E Keyboard Cross B');
        if (!restored || !b) return null;
        return { ungrouped: restored.groupId === -1, beforeB: (restored.index ?? 0) < (b.index ?? 0) };
      }, aUrl);
    }, { timeout: 10_000 }).toEqual({ ungrouped: true, beforeB: true });
    const restored = await waitForTab(serviceWorker, (tab) => tab.url === aUrl, 'restored keyboard tab not found');
    await expect(dashboard.locator(`#live-dropzone [data-tab-id="live-tab-${restored.id}"]`)).toBeVisible({ timeout: 10_000 });
  });

});
