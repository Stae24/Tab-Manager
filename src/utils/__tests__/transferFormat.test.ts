import { describe, expect, it } from 'vitest';
import type { Island, LiveItem, Tab, VaultIsland, VaultItem, VaultTab } from '../../types/index';
import {
  MAX_TRANSFER_GROUPS,
  MAX_TRANSFER_TABS,
  TRANSFER_FORMAT,
  TRANSFER_VERSION,
  buildCsvList,
  buildMarkdownList,
  buildTransferDocument,
  buildWindowImportPlan,
  countDuplicateTransferTabs,
  getTransferFileName,
  getTransferStats,
  getTransferUrlKind,
  getTransferItems,
  isWindowRestorableTransferUrl,
  parseTransferInput,
  serializeTransferDocument,
  type TransferItem,
  type TransferRestoreSettings
} from '../transferFormat';

const liveTab = (overrides: Partial<Tab> = {}): Tab => ({
  id: 'live-tab-1',
  title: 'Example',
  url: 'https://example.com/',
  favicon: 'https://example.com/favicon.ico',
  active: false,
  discarded: false,
  windowId: 9,
  index: 0,
  groupId: -1,
  pinned: false,
  muted: false,
  ...overrides
});

const liveIsland = (overrides: Partial<Island> = {}): Island => ({
  id: 'live-group-4',
  title: 'Work',
  color: 'blue',
  collapsed: true,
  tabs: [liveTab({ id: 'live-tab-2', title: 'Docs', url: 'https://docs.example.com', pinned: true, muted: true, discarded: true })],
  ...overrides
});

const vaultTab = (overrides: Partial<VaultTab> = {}): VaultTab => ({
  id: 'vault-tab-1',
  title: 'Saved',
  url: 'https://saved.example.com/path',
  favicon: 'https://saved.example.com/favicon.ico',
  savedAt: 123,
  originalId: 77,
  ...overrides
});

const vaultIsland = (overrides: Partial<VaultIsland> = {}): VaultIsland => ({
  id: 'vault-group-1',
  title: 'Reading',
  color: 'red',
  collapsed: false,
  tabs: [vaultTab({ id: 'vault-tab-2', wasPinned: true, wasMuted: true, wasFrozen: true })],
  savedAt: 123,
  originalId: 4,
  ...overrides
});

const defaultSettings: TransferRestoreSettings = {
  restorePinnedState: true,
  restoreMutedState: true,
  restoreFrozenState: true
};

describe('transfer format creation', () => {
  it('exports only portable live and vault data', () => {
    const document = buildTransferDocument({
      live: [liveIsland() as LiveItem, liveTab({ id: 'live-tab-3' })],
      vault: [vaultIsland(), vaultTab({ id: 'vault-tab-3' })],
      exportedAt: new Date('2026-12-27T10:00:00.000Z')
    });

    expect(document.format).toBe(TRANSFER_FORMAT);
    expect(document.version).toBe(TRANSFER_VERSION);
    expect(document.exportedAt).toBe('2026-12-27T10:00:00.000Z');
    expect(document.live?.items).toEqual([
      {
        title: 'Work',
        color: 'blue',
        collapsed: true,
        tabs: [{ title: 'Docs', url: 'https://docs.example.com', pinned: true, muted: true, discarded: true }]
      },
      { title: 'Example', url: 'https://example.com/' }
    ]);
    expect(document.vault?.items).toEqual([
      {
        title: 'Reading',
        color: 'red',
        tabs: [{ title: 'Saved', url: 'https://saved.example.com/path', pinned: true, muted: true, discarded: true }]
      },
      { title: 'Saved', url: 'https://saved.example.com/path' }
    ]);

    const serialized = serializeTransferDocument(document);
    expect(serialized).not.toContain('live-tab-');
    expect(serialized).not.toContain('windowId');
    expect(serialized).not.toContain('favicon');
    expect(serialized).not.toContain('originalId');
    expect(serialized).not.toContain('savedAt');
  });

  it('omits sections that were not selected', () => {
    const liveOnly = buildTransferDocument({ live: [liveTab() as LiveItem] });
    expect(liveOnly.live).toBeDefined();
    expect(liveOnly.vault).toBeUndefined();

    const vaultOnly = buildTransferDocument({ vault: [vaultTab()] });
    expect(vaultOnly.live).toBeUndefined();
    expect(vaultOnly.vault).toBeDefined();
  });

  it('falls back to grey for unknown group colors', () => {
    const document = buildTransferDocument({
      live: [liveIsland({ color: 'not-a-color' })]
    });
    const first = document.live?.items[0];
    expect(first && 'color' in first ? first.color : null).toBe('grey');
  });
});

describe('parsing transfer exports', () => {
  it('round-trips a current export with stats', () => {
    const original = buildTransferDocument({
      live: [liveIsland() as LiveItem],
      vault: [vaultIsland(), vaultTab()],
      exportedAt: new Date('2026-12-27T10:00:00.000Z')
    });

    const parsed = parseTransferInput(serializeTransferDocument(original));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.isLegacy).toBe(false);
    expect(parsed.value.issues).toEqual([]);
    expect(parsed.value.stats).toEqual({
      live: { groups: 1, tabs: 1 },
      vault: { groups: 1, tabs: 2 },
      groups: 2,
      tabs: 3
    });
    expect(parsed.value.document).toEqual(original);
    expect(getTransferItems(parsed.value.document)).toHaveLength(3);
    expect(getTransferStats(parsed.value.document).tabs).toBe(3);
  });

  it('imports the previous raw { islands, vault } export format', () => {
    const legacy = {
      islands: [
        {
          id: 'live-group-1',
          title: 'Legacy live',
          color: 'purple',
          collapsed: false,
          tabs: [
            { id: 1, title: 'Live tab', url: 'https://one.example.com', pinned: true, muted: true, discarded: true, windowId: 3 }
          ]
        }
      ],
      vault: [
        {
          id: 'vault-group-old',
          title: 'Legacy vault',
          color: 'green',
          collapsed: true,
          tabs: [
            { id: 'vault-a', title: 'Saved tab', url: 'https://two.example.com', wasPinned: true, wasMuted: true, wasFrozen: true, savedAt: 5 }
          ]
        }
      ]
    };

    const parsed = parseTransferInput(JSON.stringify(legacy));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.isLegacy).toBe(true);
    expect(parsed.value.issues.map((issue) => issue.code)).toContain('legacy-format');
    expect(parsed.value.stats.tabs).toBe(2);
    expect(parsed.value.document.live?.items[0]).toMatchObject({
      title: 'Legacy live',
      tabs: [{ title: 'Live tab', url: 'https://one.example.com', pinned: true, muted: true, discarded: true }]
    });
    expect(parsed.value.document.vault?.items[0]).toMatchObject({
      title: 'Legacy vault',
      collapsed: true,
      tabs: [{ title: 'Saved tab', url: 'https://two.example.com', pinned: true, muted: true, discarded: true }]
    });
  });

  it('keeps empty vault groups but drops groups whose tabs were all invalid', () => {
    const document = buildTransferDocument({ vault: [vaultIsland({ title: 'Empty', tabs: [] })] });
    const raw = JSON.parse(serializeTransferDocument(document)) as Record<string, unknown>;
    const vault = raw.vault as { items: unknown[] };
    vault.items.push({
      title: 'Unsafe',
      color: 'blue',
      tabs: [{ title: 'Bad', url: 'javascript:alert(1)' }]
    });
    vault.items.push({
      title: 'Mixed',
      color: 'blue',
      tabs: [
        { title: 'Bad', url: 'javascript:alert(1)' },
        { title: 'Good', url: 'https://good.example.com' }
      ]
    });

    const parsed = parseTransferInput(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const items = parsed.value.document.vault?.items ?? [];
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ title: 'Empty', tabs: [] });
    expect(items[1]).toMatchObject({ title: 'Mixed', tabs: [{ title: 'Good' }] });
    expect(parsed.value.issues.find((issue) => issue.code === 'invalid-url')?.count).toBe(2);
  });

  it('rejects invalid, empty, unsupported, and unsafe-scheme documents', () => {
    expect(parseTransferInput('   ')).toEqual({ ok: false, error: 'Nothing to import. Paste an export or choose a file.' });
    expect(parseTransferInput('{ broken').ok).toBe(false);
    expect(parseTransferInput(JSON.stringify({ hello: 'world' }))).toEqual({
      ok: false,
      error: "This file isn't a Tab Manager export."
    });
    expect(parseTransferInput(JSON.stringify({
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exportedAt: '',
      live: { items: [{ title: 'Bad', url: 'data:text/html,hi' }] }
    })).ok).toBe(false);

    const future = parseTransferInput(JSON.stringify({
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION + 1,
      exportedAt: ''
    }));
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.error).toContain('newer version');
  });

  it('drops unsafe URLs while accepting browser-internal pages for the vault', () => {
    const raw = {
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exportedAt: '',
      vault: {
        items: [
          { title: 'JS', url: 'javascript:alert(1)' },
          { title: 'Data', url: 'data:text/plain,secret' },
          { title: 'Bad HTTP', url: 'http://' },
          { title: 'Settings', url: 'chrome://settings' },
          { title: 'Blank', url: 'about:blank' },
          { title: 'Local', url: 'file:///tmp/test.html' }
        ]
      }
    };

    const parsed = parseTransferInput(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.document.vault?.items.map((item) => 'url' in item ? item.url : '')).toEqual([
      'chrome://settings',
      'about:blank',
      'file:///tmp/test.html'
    ]);
    expect(parsed.value.issues.find((issue) => issue.code === 'invalid-url')?.count).toBe(3);
  });

  it('truncates excessively long titles with a warning', () => {
    const raw = {
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exportedAt: '',
      vault: { items: [{ title: 'A'.repeat(2500), url: 'https://example.com' }] }
    };
    const parsed = parseTransferInput(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const item = parsed.value.document.vault?.items[0];
    expect(item && 'title' in item ? item.title.length : 0).toBe(2000);
    expect(parsed.value.issues.some((issue) => issue.code === 'truncated-title')).toBe(true);
  });

  it('enforces import limits and reports omissions', () => {
    const tabs = Array.from({ length: MAX_TRANSFER_TABS + 2 }, (_, index) => ({
      title: `Tab ${index}`,
      url: `https://example.com/${index}`
    }));
    const rawTabs = {
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exportedAt: '',
      live: { items: tabs }
    };
    const parsedTabs = parseTransferInput(JSON.stringify(rawTabs));
    expect(parsedTabs.ok).toBe(true);
    if (parsedTabs.ok) {
      expect(parsedTabs.value.stats.tabs).toBe(MAX_TRANSFER_TABS);
      expect(parsedTabs.value.issues.find((issue) => issue.code === 'omitted-tabs')?.count).toBe(2);
    }

    const groups = Array.from({ length: MAX_TRANSFER_GROUPS + 1 }, (_, index) => ({
      title: `Group ${index}`,
      color: 'blue',
      tabs: []
    }));
    const parsedGroups = parseTransferInput(JSON.stringify({
      format: TRANSFER_FORMAT,
      version: TRANSFER_VERSION,
      exportedAt: '',
      vault: { items: groups }
    }));
    expect(parsedGroups.ok).toBe(true);
    if (parsedGroups.ok) {
      expect(parsedGroups.value.stats.groups).toBe(MAX_TRANSFER_GROUPS);
      expect(parsedGroups.value.issues.find((issue) => issue.code === 'omitted-groups')?.count).toBe(1);
    }
  });
});

describe('URL validation', () => {
  it('classifies web, file, about and browser-internal URLs', () => {
    expect(getTransferUrlKind('https://example.com/a')).toBe('web');
    expect(getTransferUrlKind('HTTP://example.com')).toBe('web');
    expect(getTransferUrlKind('file:///tmp/page.html')).toBe('file');
    expect(getTransferUrlKind('about:blank')).toBe('about');
    expect(getTransferUrlKind('chrome://settings')).toBe('browser');
    expect(getTransferUrlKind('edge://settings')).toBe('browser');
  });

  it('rejects unsafe and malformed URLs', () => {
    expect(getTransferUrlKind('javascript:alert(1)')).toBeNull();
    expect(getTransferUrlKind('data:text/html,hello')).toBeNull();
    expect(getTransferUrlKind('vbscript:msgbox(1)')).toBeNull();
    expect(getTransferUrlKind('chrome-extension://abc/page.html')).toBeNull();
    expect(getTransferUrlKind('not a url')).toBeNull();
    expect(getTransferUrlKind('https://example.com/\nnext')).toBeNull();
    expect(getTransferUrlKind('http://')).toBeNull();
    expect(getTransferUrlKind('about:')).toBeNull();
    expect(getTransferUrlKind('file://')).toBeNull();
  });

  it('only restores web, file and about pages into browser windows', () => {
    expect(isWindowRestorableTransferUrl('https://example.com')).toBe(true);
    expect(isWindowRestorableTransferUrl('file:///tmp/a.html')).toBe(true);
    expect(isWindowRestorableTransferUrl('about:blank')).toBe(true);
    expect(isWindowRestorableTransferUrl('chrome://settings')).toBe(false);
    expect(isWindowRestorableTransferUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('window import planning', () => {
  const items: TransferItem[] = [
    {
      title: 'Group',
      color: 'blue',
      collapsed: true,
      tabs: [
        { title: 'Pinned in group', url: 'https://pinned.example.com', pinned: true, muted: true },
        { title: 'Normal', url: 'https://normal.example.com', discarded: true },
        { title: 'Browser only', url: 'chrome://settings' }
      ]
    },
    { title: 'Standalone pinned', url: 'https://standalone.example.com', pinned: true },
    { title: 'Empty group', color: 'red', tabs: [] }
  ];

  it('extracts pinned group tabs when pin restoration is enabled', () => {
    const plan = buildWindowImportPlan(items, defaultSettings);

    expect(plan.totalTabs).toBe(3);
    expect(plan.totalGroups).toBe(1);
    expect(plan.skippedUnsupportedTabs).toBe(1);
    expect(plan.skippedGroups).toBe(1);
    expect(plan.extractedPinnedTabs).toBe(1);

    expect(plan.steps).toEqual([
      { type: 'tab', tab: { title: 'Pinned in group', url: 'https://pinned.example.com', pinned: true, muted: true } },
      { type: 'group', title: 'Group', color: 'blue', collapsed: true, tabs: [{ title: 'Normal', url: 'https://normal.example.com', discarded: true }] },
      { type: 'tab', tab: { title: 'Standalone pinned', url: 'https://standalone.example.com', pinned: true } }
    ]);
  });

  it('keeps pinned group tabs in their group when pin restoration is disabled', () => {
    const plan = buildWindowImportPlan(items, {
      restorePinnedState: false,
      restoreMutedState: false,
      restoreFrozenState: false
    });

    expect(plan.extractedPinnedTabs).toBe(0);
    expect(plan.totalGroups).toBe(1);
    expect(plan.totalTabs).toBe(3);

    const group = plan.steps.find((step) => step.type === 'group');
    expect(group && group.type === 'group' ? group.tabs : []).toEqual([
      { title: 'Pinned in group', url: 'https://pinned.example.com' },
      { title: 'Normal', url: 'https://normal.example.com' }
    ]);
    const standalone = plan.steps.find((step) => step.type === 'tab');
    expect(standalone && standalone.type === 'tab' ? standalone.tab.pinned : undefined).toBeUndefined();
  });

  it('returns no steps when no tab can be opened in a window', () => {
    const plan = buildWindowImportPlan(
      [{ title: 'Internal', url: 'chrome://extensions' }],
      defaultSettings
    );
    expect(plan.steps).toEqual([]);
    expect(plan.totalTabs).toBe(0);
    expect(plan.skippedUnsupportedTabs).toBe(1);
  });
});

describe('duplicate detection and list exports', () => {
  it('detects duplicates using the normalization used for vault matching', () => {
    const items: TransferItem[] = [
      {
        title: 'Group',
        color: 'blue',
        tabs: [
          { title: 'A', url: 'https://www.example.com/path/?utm_source=newsletter' },
          { title: 'B', url: 'https://other.example.com/' }
        ]
      }
    ];
    const existing = ['https://example.com/path'];
    expect(countDuplicateTransferTabs(items, existing)).toBe(1);
  });

  it('escapes CSV cells and protects against spreadsheet formulas', () => {
    const live: LiveItem[] = [liveTab({ title: '=HYPERLINK("bad")', url: 'https://example.com/?a=1&b=2' })];
    const csv = buildCsvList(live, []);
    expect(csv).toContain("'=HYPERLINK(\"\"bad\"\")");
    expect(csv).toContain('"https://example.com/?a=1&b=2"');
  });

  it('builds readable Markdown with safe link syntax', () => {
    const vault: VaultItem[] = [
      vaultIsland({
        title: 'Notes [1]',
        tabs: [vaultTab({ title: 'A [link]', url: 'https://example.com/a b' })]
      })
    ];
    const markdown = buildMarkdownList(undefined, vault);
    expect(markdown).toContain('## Vault');
    expect(markdown).not.toContain('## Live Workspace');
    expect(markdown).toContain('### Notes \\[1\\]');
    expect(markdown).toContain('- [A \\[link\\]](<https://example.com/a%20b>)');
  });

  it('creates dated file names for each source', () => {
    const date = new Date(2026, 11, 27);
    expect(getTransferFileName('live', '.tabmanager.json', date)).toBe('tab-manager-live-2026-12-27.tabmanager.json');
    expect(getTransferFileName('vault', '.csv', date)).toBe('tab-manager-vault-2026-12-27.csv');
    expect(getTransferFileName('both', '.md', date)).toBe('tab-manager-all-2026-12-27.md');
  });
});
