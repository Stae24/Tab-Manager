/// <reference types="node" />
import { describe, test, expect } from 'vitest';
import { tokenize, parseQuery } from '../../parser';
import { applyAllFilters, applyTextSearch } from '../../filters';
import { buildDuplicateMap } from '../../utils';
import { normalizeConnectionUrl } from '../../../utils/urlNormalization';
import { sortResults, buildSearchContext } from '../../engine';
import type { Tab } from '../../../types/index';
import type { SearchResult, SearchContext, BangType } from '../../types';

function createMockTab(overrides: Partial<Tab> = {}): Tab {
  return {
    id: `live-tab-${Math.random().toString(36).slice(2)}`,
    title: 'Test Tab',
    url: 'https://example.com/page',
    favicon: '',
    active: false,
    discarded: false,
    windowId: 1,
    index: 0,
    groupId: -1,
    ...overrides,
  };
}

function generateTabs(count: number): Tab[] {
  return Array.from({ length: count }, (_, i) => createMockTab({
    id: `live-tab-${i}`,
    title: `Tab ${i}`,
    url: `https://example${i % 10}.com/page/${i}`,
  }));
}

function getHeapUsedMB(): number {
  const usage = process.memoryUsage();
  return usage.heapUsed / 1024 / 1024;
}

function forceGC(): void {
  if (global.gc) {
    global.gc();
  }
}

function getStableHeapMB(): number {
  forceGC();
  forceGC();
  // Sample a few times and take the minimum: a single GC may not fully
  // compact the heap, and absolute heapUsed fluctuates between collections.
  let min = getHeapUsedMB();
  for (let i = 0; i < 3; i++) {
    forceGC();
    const v = getHeapUsedMB();
    if (v < min) min = v;
  }
  return min;
}

function warmup(fn: () => void, iterations = 100): void {
  for (let i = 0; i < iterations; i++) fn();
  forceGC();
}

describe('Memory Leak Detection', () => {
  const COMPLEX_QUERY = '!audio !frozen !grouped !pin !browser !local !ip !solo !duplicate !vault';

  describe('parser memory', () => {
    test('tokenize does not accumulate memory', () => {
      warmup(() => tokenize(COMPLEX_QUERY));
      const initial = getStableHeapMB();

      for (let i = 0; i < 10000; i++) {
        tokenize(COMPLEX_QUERY);
      }

      const final = getStableHeapMB();
      const growth = final - initial;

      expect(growth).toBeLessThan(50);
    });

    test('parseQuery does not accumulate memory', () => {
      warmup(() => parseQuery(COMPLEX_QUERY));
      const initial = getStableHeapMB();

      for (let i = 0; i < 10000; i++) {
        parseQuery(COMPLEX_QUERY);
      }

      const final = getStableHeapMB();
      const growth = final - initial;

      expect(growth).toBeLessThan(50);
    });
  });

  describe('filter memory', () => {
    test('applyAllFilters does not accumulate memory', () => {
      const tabs = generateTabs(100);
      const context: SearchContext = {
        allTabs: tabs,
        vaultItems: [],
        groups: new Map(),
        scope: 'current',
        duplicateMap: new Map(),
        localPatterns: [],
      };

      const bangs: Array<{ type: BangType; negated: boolean }> = [
        { type: 'audio', negated: false },
        { type: 'frozen', negated: false },
        { type: 'grouped', negated: false },
      ];

      warmup(() => {
      for (const tab of tabs) {
        applyAllFilters(tab, bangs, context);
      }
    });
      const initial = getStableHeapMB();

      for (let i = 0; i < 10000; i++) {
        for (const tab of tabs) {
          applyAllFilters(tab, bangs, context);
        }
      }

      const final = getStableHeapMB();
      const growth = final - initial;

      expect(growth).toBeLessThan(60);
    });

    test('applyTextSearch does not accumulate memory', () => {
      const tabs = generateTabs(100);
      const terms = ['youtube', 'google', 'github'];

      warmup(() => {
      for (const tab of tabs) {
        applyTextSearch(tab, terms);
      }
    });
      const initial = getStableHeapMB();

      for (let i = 0; i < 10000; i++) {
        for (const tab of tabs) {
          applyTextSearch(tab, terms);
        }
      }

      const final = getStableHeapMB();
      const growth = final - initial;

      expect(growth).toBeLessThan(100);
    });
  });

  describe('utils memory', () => {
    test('normalizeConnectionUrl does not accumulate memory', () => {
      const urls = Array.from({ length: 1000 }, (_, i) => 
        `https://example${i}.com/page/${i}?query=value#${i}`
      );

      warmup(() => urls.forEach(url => normalizeConnectionUrl(url)));
      const initial = getStableHeapMB();

      for (let iter = 0; iter < 100; iter++) {
        urls.forEach(url => normalizeConnectionUrl(url));
      }

      const final = getStableHeapMB();
      const growth = final - initial;

      expect(growth).toBeLessThan(50);
    });

    test('buildDuplicateMap does not accumulate memory', () => {
      const tabs = generateTabs(500);

      warmup(() => buildDuplicateMap(tabs));
      const initial = getStableHeapMB();

      for (let i = 0; i < 100; i++) {
        buildDuplicateMap(tabs);
      }

      const final = getStableHeapMB();
      const growth = final - initial;

      expect(growth).toBeLessThan(60);
    });
  });

  describe('engine memory', () => {
    test('sortResults does not accumulate memory', () => {
      const tabs = generateTabs(500);
      const results: SearchResult[] = tabs.map(tab => ({ tab, matchScore: 1 }));

      warmup(() => sortResults(results, 'title'));
      const initial = getStableHeapMB();

      for (let i = 0; i < 1000; i++) {
        sortResults(results, 'title');
      }

      const final = getStableHeapMB();
      const growth = final - initial;

      expect(growth).toBeLessThan(50);
    });

    test('buildSearchContext does not accumulate memory', () => {
      const tabs = generateTabs(500);

      warmup(() => buildSearchContext(tabs, [], new Map()));
      const initial = getStableHeapMB();

      for (let i = 0; i < 100; i++) {
        buildSearchContext(tabs, [], new Map());
      }

      const final = getStableHeapMB();
      const growth = final - initial;

      expect(growth).toBeLessThan(60);
    });
  });

  describe('sustained operation memory', () => {
    test('repeated search operations maintain stable memory', () => {
      const tabs = generateTabs(200);

warmup(() => tabs.filter(tab =>
  tab.title?.includes('Tab') || tab.url?.includes('example')
));

      const measurements: number[] = [];

      for (let iter = 0; iter < 10; iter++) {
        for (let i = 0; i < 1000; i++) {
          tabs.filter(tab => 
            tab.title?.includes('Tab') || tab.url?.includes('example')
          );
        }
        
        measurements.push(getStableHeapMB());
      }

      const firstHalf = measurements.slice(0, 5);
      const secondHalf = measurements.slice(5);
      const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
      const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;

      expect(Math.abs(secondAvg - firstAvg)).toBeLessThan(50);
    });
  });
});
