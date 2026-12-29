import { describe, it, expect } from 'vitest';
import {
  applyDragTargetToLive,
  applyDragTargetToVault,
  computeLiveFlatIndex,
  computeLiveIslandFlatIndex,
  getDropIndicatorRect,
  resolveDragTarget,
  resolveKeyboardDragTarget,
} from '../dnd/dragTarget';
import type {
  ActiveDragInfo,
  DragPoint,
  DragRect,
  DragTarget,
  IndicatorRect,
  PanelGeometry,
  RenderedRootItem,
} from '../dnd/dragTarget';
import type { Island, LiveItem, Tab, VaultIsland, VaultItem, VaultTab } from '../../types/index';

const rect = (left: number, top: number, right: number, bottom: number): DragRect => ({
  left,
  top,
  right,
  bottom,
});

const makeTab = (n: number, groupId = -1, index = n - 1): Tab => ({
  id: `live-tab-${n}`,
  title: `Tab ${n}`,
  url: `https://tab${n}.test`,
  favicon: '',
  active: false,
  discarded: false,
  muted: false,
  pinned: false,
  audible: false,
  groupId,
  windowId: 1,
  index,
});

const makeVaultTab = (id: string, n = 1): VaultTab => ({
  id,
  title: `Vault Tab ${n}`,
  url: `https://vault${n}.test`,
  favicon: '',
  savedAt: n,
  originalId: n,
});

const makeIsland = (id: number, tabs: Tab[], collapsed = false): Island => ({
  id: `live-group-${id}`,
  title: `Group ${id}`,
  color: 'blue',
  collapsed,
  tabs,
});

const makeVaultIsland = (id: string, tabs: VaultTab[]): VaultIsland => ({
  id,
  title: `Vault Group ${id}`,
  color: 'blue',
  collapsed: false,
  tabs,
  savedAt: 1,
  originalId: 1,
});

const makeGeometry = (
  renderedRoot: RenderedRootItem[],
  rootIds?: string[],
  panel: 'live' | 'vault' = 'live',
  extras: Partial<PanelGeometry> = {}
): PanelGeometry => ({
  panel,
  rootIds: rootIds ?? renderedRoot.map((item) => item.id),
  renderedRoot,
  panelRect: rect(0, 0, 400, 800),
  scrollRect: rect(0, 0, 400, 800),
  ...extras,
});

const groupItem = (
  id: string,
  top: number,
  bottom: number,
  tabs: Array<{ id: string; top: number; bottom: number }> | undefined,
  collapsed = false
): RenderedRootItem => ({
  id,
  isIsland: true,
  collapsed,
  rect: rect(0, top, 400, bottom),
  tabs: tabs?.map((tab) => ({ id: tab.id, rect: rect(8, tab.top, 392, tab.bottom) })),
});

const rootTabItem = (id: string, top: number, bottom: number): RenderedRootItem => ({
  id,
  isIsland: false,
  collapsed: false,
  rect: rect(0, top, 400, bottom),
});

const activeTab = (id: string, rootId: string, sourcePanel: 'live' | 'vault' = 'live'): ActiveDragInfo => ({
  kind: 'tab',
  id,
  sourcePanel,
  rootId,
});

const activeIsland = (id: string): ActiveDragInfo => ({
  kind: 'island',
  id,
  sourcePanel: 'live',
  rootId: id,
});

const point = (x: number, y: number): DragPoint => ({ x, y });

describe('resolveDragTarget - tabs at root and inside groups', () => {
  const group = groupItem('live-group-1', 0, 160, [
    { id: 'live-tab-1', top: 70, bottom: 110 },
    { id: 'live-tab-2', top: 110, bottom: 150 },
  ]);
  const below = rootTabItem('live-tab-3', 168, 208);
  const geometry = makeGeometry([group, below], ['live-group-1', 'live-tab-3']);

  it('enters an expanded group at its bottom border by 1px with append index', () => {
    // Active root tab 3 (below the group); pointer 1px inside the group's bottom border.
    const target = resolveDragTarget(geometry, point(200, 159), activeTab('live-tab-3', 'live-tab-3'));
    expect(target).toEqual({ panel: 'live', containerId: 'live-group-1', index: 2 });
  });

  it('enters the group at its content bottom for every tabGap', () => {
    for (const gap of [0, 2, 8, 16]) {
      const gapGeometry = makeGeometry(
        [
          groupItem('live-group-1', 0, 160, [
            { id: 'live-tab-1', top: 70, bottom: 110 },
            { id: 'live-tab-2', top: 110, bottom: 150 },
          ]),
          rootTabItem('live-tab-3', 168 + gap, 208 + gap),
        ],
        ['live-group-1', 'live-tab-3']
      );
      const target = resolveDragTarget(gapGeometry, point(200, 159), activeTab('live-tab-3', 'live-tab-3'));
      expect(target).toEqual({ panel: 'live', containerId: 'live-group-1', index: 2 });
    }
  });

  it('exits a group below its bottom border to the slot before the next root tab', () => {
    // Active tab 2 is inside the group; pointer 1px below the group bottom.
    const beforeNext = resolveDragTarget(geometry, point(200, 161), activeTab('live-tab-2', 'live-group-1'));
    expect(beforeNext).toEqual({ panel: 'live', containerId: 'root', index: 1 });

    // Above the next tab midpoint (188): still before it.
    const aboveMid = resolveDragTarget(geometry, point(200, 187), activeTab('live-tab-2', 'live-group-1'));
    expect(aboveMid).toEqual({ panel: 'live', containerId: 'root', index: 1 });

    // Below the next tab midpoint: now after it.
    const belowMid = resolveDragTarget(geometry, point(200, 189), activeTab('live-tab-2', 'live-group-1'));
    expect(belowMid).toEqual({ panel: 'live', containerId: 'root', index: 2 });
  });

  it('moves one row down without overshooting the next root tab', () => {
    const target = resolveDragTarget(geometry, point(200, 170), activeTab('live-tab-2', 'live-group-1'));
    expect(target).toEqual({ panel: 'live', containerId: 'root', index: 1 });

    const islands = [makeIsland(1, [makeTab(1, 1), makeTab(2, 1)]), makeTab(3)];
    const result = applyDragTargetToLive(islands, 'live-tab-2', target as DragTarget);
    expect(result?.map((item) => item.id)).toEqual(['live-group-1', 'live-tab-2', 'live-tab-3']);
    expect(result && computeLiveFlatIndex(result, 'live-tab-2')).toBe(1);
  });

  it('reorders tabs inside the same group by remaining tab midpoints', () => {
    // Active tab 1 removed; remaining [tab2] midpoint 130.
    const append = resolveDragTarget(geometry, point(200, 140), activeTab('live-tab-1', 'live-group-1'));
    expect(append).toEqual({ panel: 'live', containerId: 'live-group-1', index: 1 });

    // Active tab 2; remaining [tab1] midpoint 90. Pointer above it -> insert at 0.
    const before = resolveDragTarget(geometry, point(200, 80), activeTab('live-tab-2', 'live-group-1'));
    expect(before).toEqual({ panel: 'live', containerId: 'live-group-1', index: 0 });
  });

  it('treats a collapsed group as an opaque root item', () => {
    const collapsed = groupItem('live-group-2', 0, 30, undefined, true);
    const tabBelow = rootTabItem('live-tab-4', 40, 80);
    const geo = makeGeometry([collapsed, tabBelow], ['live-group-2', 'live-tab-4']);
    const active = activeTab('live-tab-5', 'live-tab-5');

    expect(resolveDragTarget(geo, point(200, 10), active)).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 0,
    });
    expect(resolveDragTarget(geo, point(200, 25), active)).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
  });

  it('excludes the active root tab and returns a no-op target over its own slot', () => {
    const geo = makeGeometry(
      [rootTabItem('live-tab-1', 0, 40), rootTabItem('live-tab-2', 48, 88), rootTabItem('live-tab-3', 96, 136)],
      ['live-tab-1', 'live-tab-2', 'live-tab-3']
    );
    const target = resolveDragTarget(geo, point(200, 20), activeTab('live-tab-1', 'live-tab-1'));
    expect(target).toEqual({ panel: 'live', containerId: 'root', index: 0 });
  });

  it('keeps a nested active tab group in the root list', () => {
    const geo = makeGeometry(
      [group, rootTabItem('live-tab-3', 168, 208)],
      ['live-group-1', 'live-tab-3']
    );
    // Pointer above the group: insert at root 0 (group is kept in remaining root).
    const target = resolveDragTarget(geo, point(200, 2), activeTab('live-tab-2', 'live-group-1'));
    expect(target).toEqual({ panel: 'live', containerId: 'live-group-1', index: 0 });
  });
});

describe('resolveDragTarget - zero-gap seam between expanded groups', () => {
  const groupA = groupItem('live-group-1', 0, 100, [
    { id: 'live-tab-1', top: 40, bottom: 70 },
    { id: 'live-tab-2', top: 70, bottom: 95 },
  ]);
  const groupB = groupItem('live-group-2', 100, 200, [
    { id: 'live-tab-3', top: 140, bottom: 195 },
  ]);
  const geo = makeGeometry([groupA, groupB], ['live-group-1', 'live-group-2']);
  const active = activeTab('live-tab-2', 'live-group-1');

  it('resolves the shared border band to the root slot between groups', () => {
    expect(resolveDragTarget(geo, point(200, 99), active)).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
    expect(resolveDragTarget(geo, point(200, 100), active)).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
  });

  it('enters group A above the seam band and group B below it', () => {
    const insideA = resolveDragTarget(geo, point(200, 96), active);
    expect(insideA).toEqual({ panel: 'live', containerId: 'live-group-1', index: 1 });

    const inB = resolveDragTarget(geo, point(200, 105), active);
    expect(inB).toEqual({ panel: 'live', containerId: 'live-group-2', index: 0 });
  });

  it('still reaches the seam at tabGap 0 with a root tab from below', () => {
    const target = resolveDragTarget(geo, point(200, 99), activeTab('live-tab-9', 'live-tab-9'));
    expect(target).toEqual({ panel: 'live', containerId: 'root', index: 1 });
  });
});

describe('resolveDragTarget - island (group) drags', () => {
  const g1 = groupItem('live-group-1', 0, 100, [{ id: 'live-tab-1', top: 40, bottom: 90 }]);
  const g2 = groupItem('live-group-2', 100, 300, [{ id: 'live-tab-2', top: 160, bottom: 290 }]);
  const geo = makeGeometry([g1, g2], ['live-group-1', 'live-group-2']);

  it('moves a tall group after the group under its header when dragging down', () => {
    const target = resolveDragTarget(geo, point(200, 110), activeIsland('live-group-1'));
    expect(target).toEqual({ panel: 'live', containerId: 'root', index: 1 });
  });

  it('moves a group before the group under its header when dragging up', () => {
    const target = resolveDragTarget(geo, point(200, 10), activeIsland('live-group-2'));
    expect(target).toEqual({ panel: 'live', containerId: 'root', index: 0 });
  });

  it('never targets inside another group', () => {
    const target = resolveDragTarget(geo, point(200, 250), activeIsland('live-group-1'));
    expect(target?.containerId).toBe('root');
  });

  it('returns a no-op slot when dragging over its own body', () => {
    const target = resolveDragTarget(geo, point(200, 70), activeIsland('live-group-1'));
    expect(target).toEqual({ panel: 'live', containerId: 'root', index: 0 });
  });
});

describe('resolveDragTarget - virtualization, sweep and jitter', () => {
  it('clamps above the first rendered row to that row snapshot index', () => {
    const geo = makeGeometry(
      [rootTabItem('live-tab-2', 100, 140)],
      ['live-tab-1', 'live-tab-2', 'live-tab-3', 'live-tab-4']
    );
    // Active root tab 4 is removed; remaining [1,2,3]; rendered row 2 has remaining index 1.
    const above = resolveDragTarget(geo, point(200, 50), activeTab('live-tab-4', 'live-tab-4'));
    expect(above).toEqual({ panel: 'live', containerId: 'root', index: 1 });
  });

  it('clamps below the last rendered row to last rendered index + 1, never root 0', () => {
    const geo = makeGeometry(
      [rootTabItem('live-tab-2', 100, 140)],
      ['live-tab-1', 'live-tab-2', 'live-tab-3', 'live-tab-4']
    );
    const below = resolveDragTarget(geo, point(200, 200), activeTab('live-tab-4', 'live-tab-4'));
    expect(below).toEqual({ panel: 'live', containerId: 'root', index: 2 });
  });

  it('produces monotonic insertion ordinals during a 1px pointer sweep', () => {
    const geo = makeGeometry(
      [
        groupItem('live-group-1', 0, 160, [
          { id: 'live-tab-1', top: 70, bottom: 110 },
          { id: 'live-tab-2', top: 110, bottom: 150 },
        ]),
        rootTabItem('live-tab-3', 168, 208),
        rootTabItem('live-tab-4', 216, 256),
      ],
      ['live-group-1', 'live-tab-3', 'live-tab-4']
    );
    const active = activeTab('live-tab-9', 'live-tab-9');
    let previous = -1;
    for (let y = 10; y <= 250; y += 1) {
      const target = resolveDragTarget(geo, point(200, y), active);
      expect(target).not.toBeNull();
      let ordinal: number;
      if (target?.containerId === 'live-group-1') {
        ordinal = target.index;
      } else if (target?.containerId === 'root') {
        ordinal = target.index === 0 ? 0 : target.index === 1 ? 2 : target.index === 2 ? 3 : 4;
      } else {
        ordinal = -1;
      }
      expect(ordinal).toBeGreaterThanOrEqual(previous);
      previous = ordinal;
    }
    expect(previous).toBe(4);
  });

  it('does not change target for +-3px jitter away from midpoints', () => {
    const geo = makeGeometry(
      [groupItem('live-group-1', 0, 160, [
        { id: 'live-tab-1', top: 70, bottom: 110 },
        { id: 'live-tab-2', top: 110, bottom: 150 },
      ]), rootTabItem('live-tab-3', 168, 208)],
      ['live-group-1', 'live-tab-3']
    );
    const active = activeTab('live-tab-2', 'live-group-1');
    const targets = [-3, -2, -1, 0, 1, 2, 3].map((delta) =>
      resolveDragTarget(geo, point(200, 198 + delta), active)
    );
    for (const target of targets) {
      expect(target).toEqual({ panel: 'live', containerId: 'root', index: 2 });
    }
  });

  it('works with scaled rects (uiScale simulated, pointer in viewport pixels)', () => {
    // 0.8 scale: group occupies 0..128 viewport px, tab midpoint 96.
    const scaled = makeGeometry(
      [{
        id: 'live-group-1',
        isIsland: true,
        collapsed: false,
        rect: rect(0, 0, 320, 128),
        tabs: [{ id: 'live-tab-1', rect: rect(6, 56, 314, 88) }, { id: 'live-tab-2', rect: rect(6, 88, 314, 126) }],
      }],
      ['live-group-1']
    );
    expect(resolveDragTarget(scaled, point(160, 127), activeTab('live-tab-9', 'live-tab-9'))).toEqual({
      panel: 'live',
      containerId: 'live-group-1',
      index: 2,
    });
  });
});

describe('resolveDragTarget - zones and cross-panel', () => {
  it('targets the create-island zone for live tab drags', () => {
    const geo = makeGeometry(
      [rootTabItem('live-tab-1', 0, 40)],
      ['live-tab-1'],
      'live',
      { createIslandRect: rect(0, 500, 400, 600) }
    );
    const target = resolveDragTarget(geo, point(200, 550), activeTab('live-tab-1', 'live-tab-1'));
    expect(target).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 0,
      zone: 'create-island',
    });
  });

  it('does not target create-island for vault items or islands', () => {
    const geo = makeGeometry(
      [rootTabItem('live-tab-1', 0, 40), rootTabItem('vault-tab-1', 48, 88)],
      ['live-tab-1', 'vault-tab-1'],
      'live',
      { createIslandRect: rect(0, 500, 400, 600) }
    );
    const vaultTabTarget = resolveDragTarget(geo, point(200, 550), activeTab('vault-tab-1', 'vault-tab-1', 'vault'));
    expect(vaultTabTarget).toEqual({ panel: 'live', containerId: 'root', index: 2 });
    const islandTarget = resolveDragTarget(geo, point(200, 550), activeIsland('live-group-1'));
    expect(islandTarget?.zone).toBeUndefined();
  });

  it('appends at the bottom zone', () => {
    const geo = makeGeometry(
      [rootTabItem('live-tab-1', 0, 40), rootTabItem('live-tab-2', 48, 88)],
      ['live-tab-1', 'live-tab-2'],
      'live',
      { bottomRect: rect(0, 700, 400, 780) }
    );
    const target = resolveDragTarget(geo, point(200, 750), activeTab('live-tab-1', 'live-tab-1'));
    expect(target).toEqual({ panel: 'live', containerId: 'root', index: 1, zone: 'bottom' });
  });

  it('appends at the destination root end for cross-panel drags', () => {
    const geo = makeGeometry(
      [rootTabItem('vault-tab-1', 0, 40), rootTabItem('vault-tab-2', 48, 88)],
      ['vault-tab-1', 'vault-tab-2'],
      'vault'
    );
    const target = resolveDragTarget(geo, point(200, 20), activeTab('live-tab-1', 'live-tab-1', 'live'));
    expect(target).toEqual({ panel: 'vault', containerId: 'root', index: 2 });
  });

  it('returns null outside the panel', () => {
    const geo = makeGeometry([rootTabItem('live-tab-1', 0, 40)], ['live-tab-1']);
    expect(resolveDragTarget(geo, point(500, 20), activeTab('live-tab-2', 'live-tab-2'))).toBeNull();
  });
});

describe('applyDragTarget helpers and flat indexes', () => {
  it('moves a nested tab down out of a group without overshooting', () => {
    const islands: LiveItem[] = [makeIsland(1, [makeTab(1, 1), makeTab(2, 1)]), makeTab(3, -1, 2)];
    const result = applyDragTargetToLive(islands, 'live-tab-2', {
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
    expect(result).not.toBeNull();
    expect(result?.[0].id).toBe('live-group-1');
    expect('tabs' in (result?.[0] as Island) && (result?.[0] as Island).tabs.map((t) => t.id)).toEqual(['live-tab-1']);
    expect(result?.[1].id).toBe('live-tab-2');
    expect(result?.[2].id).toBe('live-tab-3');
    expect(computeLiveFlatIndex(result ?? [], 'live-tab-2')).toBe(1);
    expect(computeLiveFlatIndex(islands, 'live-tab-2')).toBe(1);
    expect(computeLiveIslandFlatIndex(islands, 'live-group-1')).toBe(0);
  });

  it('moves a root tab into a group at a post-removal index', () => {
    const islands: LiveItem[] = [makeIsland(1, [makeTab(1, 1), makeTab(2, 1)]), makeTab(3, -1, 2)];
    const result = applyDragTargetToLive(islands, 'live-tab-3', {
      panel: 'live',
      containerId: 'live-group-1',
      index: 1,
    });
    expect(result).not.toBeNull();
    const group = result?.[0] as Island;
    expect(group.tabs.map((t) => t.id)).toEqual(['live-tab-1', 'live-tab-3', 'live-tab-2']);
    expect(result?.length).toBe(1);
    expect(computeLiveFlatIndex(result ?? [], 'live-tab-3')).toBe(1);
  });

  it('is idempotent when applying the same target twice', () => {
    const islands: LiveItem[] = [makeIsland(1, [makeTab(1, 1), makeTab(2, 1)]), makeTab(3, -1, 2)];
    const target: DragTarget = { panel: 'live', containerId: 'root', index: 1 };
    const once = applyDragTargetToLive(islands, 'live-tab-2', target);
    const twice = applyDragTargetToLive(once ?? [], 'live-tab-2', target);
    expect(twice).toEqual(once);
  });

  it('applies vault targets inside groups and to root', () => {
    const vault: VaultItem[] = [
      makeVaultIsland('vault-group-a', [makeVaultTab('vault-tab-a1'), makeVaultTab('vault-tab-a2', 2)]),
      makeVaultTab('vault-tab-b1', 3),
    ];
    const toRoot = applyDragTargetToVault(vault, 'vault-tab-a2', {
      panel: 'vault',
      containerId: 'root',
      index: 1,
    });
    expect(toRoot?.map((item) => item.id)).toEqual(['vault-group-a', 'vault-tab-a2', 'vault-tab-b1']);
    expect('tabs' in (toRoot?.[0] as VaultIsland) && (toRoot?.[0] as VaultIsland).tabs.map((t) => t.id)).toEqual([
      'vault-tab-a1',
    ]);

    const intoGroup = applyDragTargetToVault(vault, 'vault-tab-b1', {
      panel: 'vault',
      containerId: 'vault-group-a',
      index: 1,
    });
    expect(intoGroup?.length).toBe(1);
    expect('tabs' in (intoGroup?.[0] as VaultIsland) && (intoGroup?.[0] as VaultIsland).tabs.map((t) => t.id)).toEqual([
      'vault-tab-a1',
      'vault-tab-b1',
      'vault-tab-a2',
    ]);
  });

  it('computes flat indexes for root and grouped items', () => {
    const islands: LiveItem[] = [
      makeTab(1, -1, 0),
      makeIsland(10, [makeTab(2, 10, 1), makeTab(3, 10, 2)]),
      makeTab(4, -1, 3),
    ];
    expect(computeLiveFlatIndex(islands, 'live-tab-1')).toBe(0);
    expect(computeLiveFlatIndex(islands, 'live-tab-2')).toBe(1);
    expect(computeLiveFlatIndex(islands, 'live-tab-3')).toBe(2);
    expect(computeLiveFlatIndex(islands, 'live-tab-4')).toBe(3);
    expect(computeLiveIslandFlatIndex(islands, 'live-group-10')).toBe(1);
    expect(computeLiveFlatIndex(islands, 'missing')).toBeNull();
  });
});

describe('getDropIndicatorRect', () => {
  const geometry = makeGeometry(
    [
      rootTabItem('live-tab-1', 0, 40),
      rootTabItem('live-tab-2', 48, 88),
      rootTabItem('live-tab-3', 96, 136),
    ],
    ['live-tab-1', 'live-tab-2', 'live-tab-3']
  );
  const active = activeTab('live-tab-3', 'live-tab-3');

  it('places the root indicator in the gap between neighbors', () => {
    const result: IndicatorRect | null = getDropIndicatorRect(geometry, active, {
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
    expect(result).toEqual({ top: 44, left: 0, width: 400 });
  });

  it('places the root indicator above the first and below the last row', () => {
    expect(getDropIndicatorRect(geometry, active, { panel: 'live', containerId: 'root', index: 0 })).toEqual({
      top: -1,
      left: 0,
      width: 400,
    });
    expect(getDropIndicatorRect(geometry, active, { panel: 'live', containerId: 'root', index: 2 })).toEqual({
      top: 89,
      left: 0,
      width: 400,
    });
  });

  it('places a group indicator between remaining tabs', () => {
    const geo = makeGeometry(
      [groupItem('live-group-1', 0, 160, [
        { id: 'live-tab-1', top: 70, bottom: 110 },
        { id: 'live-tab-2', top: 114, bottom: 154 },
      ])],
      ['live-group-1']
    );
    const groupActive = activeTab('live-tab-3', 'live-tab-3');
    const between = getDropIndicatorRect(geo, groupActive, {
      panel: 'live',
      containerId: 'live-group-1',
      index: 1,
    });
    expect(between?.top).toBe(112);
    expect(between?.left).toBe(8);
    expect(between?.width).toBe(384);

    const append = getDropIndicatorRect(geo, groupActive, {
      panel: 'live',
      containerId: 'live-group-1',
      index: 2,
    });
    expect(append?.top).toBe(155);
  });

  it('excludes the active tab from group indicator neighbors', () => {
    const geo = makeGeometry(
      [groupItem('live-group-1', 0, 160, [
        { id: 'live-tab-1', top: 70, bottom: 110 },
        { id: 'live-tab-2', top: 114, bottom: 154 },
      ])],
      ['live-group-1']
    );
    const result = getDropIndicatorRect(geo, activeTab('live-tab-1', 'live-group-1'), {
      panel: 'live',
      containerId: 'live-group-1',
      index: 0,
    });
    expect(result?.top).toBe(113);
  });

  it('returns null for create-island and cross-panel targets', () => {
    const geo = makeGeometry([rootTabItem('live-tab-1', 0, 40)], ['live-tab-1']);
    expect(getDropIndicatorRect(geo, active, {
      panel: 'live',
      containerId: 'root',
      index: 0,
      zone: 'create-island',
    })).toBeNull();
    expect(getDropIndicatorRect(geo, active, {
      panel: 'vault',
      containerId: 'root',
      index: 0,
    })).toBeNull();
  });
});

describe('resolveKeyboardDragTarget', () => {
  const tab1 = makeTab(1, 10, 0);
  const tab2 = makeTab(2, 10, 1);
  const tab3 = makeTab(3, -1, 2);
  const islands: LiveItem[] = [makeIsland(10, [tab1, tab2]), tab3];
  const vault: VaultItem[] = [makeVaultTab('vault-tab-1')];

  it('moves a nested tab onto a root tab using array-move slot semantics', () => {
    const active = activeTab('live-tab-1', 'live-group-10');
    expect(resolveKeyboardDragTarget(islands, vault, active, 'live-tab-3')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 2,
    });
  });

  it('moves a root tab down over another root tab after it', () => {
    const rootIslands: LiveItem[] = [makeTab(1), makeTab(2, -1, 1)];
    const active = activeTab('live-tab-1', 'live-tab-1');
    expect(resolveKeyboardDragTarget(rootIslands, [], active, 'live-tab-2')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
  });

  it('moves a root tab up over another root tab before it', () => {
    const rootIslands: LiveItem[] = [makeTab(1), makeTab(2, -1, 1)];
    const active = activeTab('live-tab-2', 'live-tab-2');
    expect(resolveKeyboardDragTarget(rootIslands, [], active, 'live-tab-1')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 0,
    });
  });

  it('reorders inside the same group', () => {
    const extra = makeTab(4, 10, 2);
    const grouped: LiveItem[] = [makeIsland(10, [tab1, tab2, extra])];
    const active = activeTab('live-tab-1', 'live-group-10');
    expect(resolveKeyboardDragTarget(grouped, [], active, 'live-tab-4')).toEqual({
      panel: 'live',
      containerId: 'live-group-10',
      index: 2,
    });
  });

  it('drops onto an expanded group at the end', () => {
    const active = activeTab('live-tab-3', 'live-tab-3');
    expect(resolveKeyboardDragTarget(islands, vault, active, 'live-group-10')).toEqual({
      panel: 'live',
      containerId: 'live-group-10',
      index: 2,
    });
  });

  it('treats a collapsed group as a root slot', () => {
    const collapsedGroup: Island = { ...makeIsland(20, [makeTab(9, 20)]), collapsed: true };
    const list: LiveItem[] = [makeTab(1), collapsedGroup, makeTab(3, -1, 2)];
    const active = activeTab('live-tab-1', 'live-tab-1');
    expect(resolveKeyboardDragTarget(list, [], active, 'live-group-20')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
  });

  it('moves an island over another island by direction', () => {
    const g1 = makeIsland(1, [makeTab(1, 1)]);
    const g2 = makeIsland(2, [makeTab(2, 2)]);
    const list: LiveItem[] = [g1, g2];
    expect(resolveKeyboardDragTarget(list, [], activeIsland('live-group-1'), 'live-group-2')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
    expect(resolveKeyboardDragTarget(list, [], activeIsland('live-group-2'), 'live-group-1')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 0,
    });
  });

  it('handles zones, cross-panel and self drops', () => {
    const active = activeTab('live-tab-1', 'live-tab-1');
    expect(resolveKeyboardDragTarget(islands, vault, active, 'create-island-dropzone')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 2,
      zone: 'create-island',
    });
    expect(resolveKeyboardDragTarget(islands, vault, active, 'live-bottom')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 2,
    });
    expect(resolveKeyboardDragTarget(islands, vault, active, 'vault-dropzone')).toEqual({
      panel: 'vault',
      containerId: 'root',
      index: 1,
    });
    expect(resolveKeyboardDragTarget(islands, vault, active, 'live-tab-1')).toBeNull();
    expect(resolveKeyboardDragTarget(islands, vault, active, 'missing')).toBeNull();
  });

  it('handles vault drags inside vault and to live append', () => {
    const vaultTab = vault[0];
    const active = activeTab('vault-tab-1', 'vault-tab-1', 'vault');
    expect(resolveKeyboardDragTarget(islands, vault, active, 'vault-bottom')).toEqual({
      panel: 'vault',
      containerId: 'root',
      index: 0,
    });
    expect(resolveKeyboardDragTarget(islands, vault, active, 'live-bottom')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 2,
    });
    expect(vaultTab.id).toBe('vault-tab-1');
  });
});
