import { describe, it, expect } from 'vitest';
import {
  applyDragTargetToLive,
  applyDragTargetToVault,
  buildDragPreview,
  computeLiveFlatIndex,
  computeLiveIslandFlatIndex,
  resolveDragTarget,
  resolveKeyboardDragTarget,
} from '../dnd/dragTarget';
import type {
  ActiveDragInfo,
  DragPoint,
  DragRect,
  DragTarget,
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
    // Pointer above the group header: insert at root 0 (group is kept in remaining root).
    const target = resolveDragTarget(geo, point(200, 2), activeTab('live-tab-2', 'live-group-1'));
    expect(target).toEqual({ panel: 'live', containerId: 'root', index: 0 });
  });

  it('maps the group header above its first tab to the root slot before the group even below the group midpoint', () => {
    // Tall header: group midpoint is 80, first tab starts at 90. A pointer at 85 is
    // below the group midpoint but still in the header, so it must not jump after
    // the group or into its tabs when the preview reflows.
    const tallGroup = groupItem('live-group-1', 0, 160, [
      { id: 'live-tab-1', top: 90, bottom: 130 },
      { id: 'live-tab-2', top: 130, bottom: 150 },
    ]);
    const belowTab = rootTabItem('live-tab-3', 168, 208);
    const tallGeometry = makeGeometry([tallGroup, belowTab], ['live-group-1', 'live-tab-3']);

    expect(resolveDragTarget(tallGeometry, point(200, 85), activeTab('live-tab-3', 'live-tab-3'))).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 0,
    });
    expect(resolveDragTarget(tallGeometry, point(200, 85), activeTab('live-tab-2', 'live-group-1'))).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 0,
    });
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

  it('enters group A above the seam band and group B once the pointer reaches its tab area', () => {
    const insideA = resolveDragTarget(geo, point(200, 96), active);
    expect(insideA).toEqual({ panel: 'live', containerId: 'live-group-1', index: 1 });

    // The group B header (y 100..140) resolves to the root slot between the groups.
    const inHeader = resolveDragTarget(geo, point(200, 105), active);
    expect(inHeader).toEqual({ panel: 'live', containerId: 'root', index: 1 });

    const inB = resolveDragTarget(geo, point(200, 145), active);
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
    expect(vaultTabTarget).toEqual({ panel: 'live', containerId: 'root', index: 1 });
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

  it('targets the hovered root slot for cross-panel tab drags', () => {
    const geo = makeGeometry(
      [rootTabItem('vault-tab-1', 0, 40), rootTabItem('vault-tab-2', 48, 88)],
      ['vault-tab-1', 'vault-tab-2'],
      'vault'
    );
    const active = activeTab('live-tab-1', 'live-tab-1', 'live');
    expect(resolveDragTarget(geo, point(200, 10), active)).toEqual({ panel: 'vault', containerId: 'root', index: 0 });
    expect(resolveDragTarget(geo, point(200, 60), active)).toEqual({ panel: 'vault', containerId: 'root', index: 1 });
    expect(resolveDragTarget(geo, point(200, 120), active)).toEqual({ panel: 'vault', containerId: 'root', index: 2 });
  });

  it('targets inside an expanded group in the other panel', () => {
    const geo = makeGeometry(
      [
        rootTabItem('vault-tab-0', 0, 40),
        groupItem('vault-group-1', 48, 208, [
          { id: 'vault-tab-1', top: 86, bottom: 126 },
          { id: 'vault-tab-2', top: 130, bottom: 170 },
        ]),
        rootTabItem('vault-tab-3', 216, 256),
      ],
      ['vault-tab-0', 'vault-group-1', 'vault-tab-3'],
      'vault'
    );
    const active = activeTab('live-tab-1', 'live-tab-1', 'live');
    expect(resolveDragTarget(geo, point(200, 100), active)).toEqual({ panel: 'vault', containerId: 'vault-group-1', index: 0 });
    expect(resolveDragTarget(geo, point(200, 130), active)).toEqual({ panel: 'vault', containerId: 'vault-group-1', index: 1 });
    expect(resolveDragTarget(geo, point(200, 190), active)).toEqual({ panel: 'vault', containerId: 'vault-group-1', index: 2 });
    expect(resolveDragTarget(geo, point(200, 65), active)).toEqual({ panel: 'vault', containerId: 'root', index: 1 });
  });

  it('treats a collapsed group in the other panel as one root row', () => {
    const geo = makeGeometry(
      [groupItem('vault-group-1', 0, 40, undefined, true), rootTabItem('vault-tab-2', 48, 88)],
      ['vault-group-1', 'vault-tab-2'],
      'vault'
    );
    const active = activeTab('live-tab-1', 'live-tab-1', 'live');
    expect(resolveDragTarget(geo, point(200, 10), active)).toEqual({ panel: 'vault', containerId: 'root', index: 0 });
    expect(resolveDragTarget(geo, point(200, 60), active)).toEqual({ panel: 'vault', containerId: 'root', index: 1 });
    expect(resolveDragTarget(geo, point(200, 120), active)).toEqual({ panel: 'vault', containerId: 'root', index: 2 });
  });

  it('keeps cross-panel island drags at root slots', () => {
    const geo = makeGeometry(
      [
        rootTabItem('vault-tab-1', 0, 40),
        groupItem('vault-group-1', 48, 208, [{ id: 'vault-tab-2', top: 86, bottom: 126 }]),
      ],
      ['vault-tab-1', 'vault-group-1'],
      'vault'
    );
    const active: ActiveDragInfo = { kind: 'island', id: 'live-group-1', sourcePanel: 'live', rootId: 'live-group-1' };
    expect(resolveDragTarget(geo, point(200, 10), active)).toEqual({ panel: 'vault', containerId: 'root', index: 0 });
    expect(resolveDragTarget(geo, point(200, 100), active)).toEqual({ panel: 'vault', containerId: 'root', index: 1 });
    expect(resolveDragTarget(geo, point(200, 230), active)).toEqual({ panel: 'vault', containerId: 'root', index: 2 });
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

describe('buildDragPreview', () => {
  const island = makeIsland(1, [makeTab(1, 1), makeTab(2, 1)]);
  const rootTab = makeTab(3, -1, 2);
  const islands: LiveItem[] = [island, rootTab];

  it('moves a nested tab to a root slot in the preview', () => {
    const preview = buildDragPreview(islands, [], activeTab('live-tab-2', 'live-group-1'), {
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
    expect(preview?.islands.map((item) => item.id)).toEqual(['live-group-1', 'live-tab-2', 'live-tab-3']);
    const group = preview?.islands[0] as Island;
    expect(group.tabs.map((tab) => tab.id)).toEqual(['live-tab-1']);
  });

  it('moves a root tab into a group in the preview', () => {
    const preview = buildDragPreview(islands, [], activeTab('live-tab-3', 'live-tab-3'), {
      panel: 'live',
      containerId: 'live-group-1',
      index: 1,
    });
    expect(preview?.islands.map((item) => item.id)).toEqual(['live-group-1']);
    const group = preview?.islands[0] as Island;
    expect(group.tabs.map((tab) => tab.id)).toEqual(['live-tab-1', 'live-tab-3', 'live-tab-2']);
  });

  it('returns null for no target and for the create-island zone', () => {
    expect(buildDragPreview(islands, [], activeTab('live-tab-3', 'live-tab-3'), null)).toBeNull();
    expect(buildDragPreview(islands, [], activeTab('live-tab-3', 'live-tab-3'), {
      panel: 'live',
      containerId: 'root',
      index: 2,
      zone: 'create-island',
    })).toBeNull();
  });

  it('moves a live tab to the end of the vault preview and back', () => {
    const vault: VaultItem[] = [makeVaultTab('vault-tab-1')];
    const toVault = buildDragPreview(islands, vault, activeTab('live-tab-3', 'live-tab-3'), {
      panel: 'vault',
      containerId: 'root',
      index: vault.length,
    });
    expect(toVault?.islands.map((item) => item.id)).toEqual(['live-group-1']);
    expect(toVault?.vault.map((item) => item.id)).toEqual(['vault-tab-1', 'live-tab-3']);

    const toLive = buildDragPreview(islands, vault, activeTab('vault-tab-1', 'vault-tab-1', 'vault'), {
      panel: 'live',
      containerId: 'root',
      index: islands.length,
    });
    expect(toLive?.vault).toEqual([]);
    expect(toLive?.islands.map((item) => item.id)).toEqual(['live-group-1', 'live-tab-3', 'vault-tab-1']);
  });

  it('previews cross-panel tabs at root, group and middle slots', () => {
    const vault: VaultItem[] = [
      makeVaultTab('vault-tab-1'),
      makeVaultIsland('vault-group-1', [makeVaultTab('vault-tab-2'), makeVaultTab('vault-tab-3')]),
    ];
    const liveTab = activeTab('live-tab-3', 'live-tab-3');

    const toVaultRoot = buildDragPreview(islands, vault, liveTab, {
      panel: 'vault',
      containerId: 'root',
      index: 1,
    });
    expect(toVaultRoot?.vault.map((item) => item.id)).toEqual(['vault-tab-1', 'live-tab-3', 'vault-group-1']);
    expect(toVaultRoot?.islands.map((item) => item.id)).toEqual(['live-group-1']);

    const toVaultGroup = buildDragPreview(islands, vault, liveTab, {
      panel: 'vault',
      containerId: 'vault-group-1',
      index: 1,
    });
    expect(toVaultGroup?.vault.map((item) => item.id)).toEqual(['vault-tab-1', 'vault-group-1']);
    const vaultGroup = toVaultGroup?.vault[1] as VaultIsland;
    expect(vaultGroup.tabs.map((tab) => tab.id)).toEqual(['vault-tab-2', 'live-tab-3', 'vault-tab-3']);
    expect(toVaultGroup?.islands.map((item) => item.id)).toEqual(['live-group-1']);

    const toLiveGroup = buildDragPreview(islands, vault, activeTab('vault-tab-2', 'vault-group-1', 'vault'), {
      panel: 'live',
      containerId: 'live-group-1',
      index: 1,
    });
    expect(toLiveGroup?.islands.map((item) => item.id)).toEqual(['live-group-1', 'live-tab-3']);
    const liveGroup = toLiveGroup?.islands[0] as Island;
    expect(liveGroup.tabs.map((tab) => tab.id)).toEqual(['live-tab-1', 'vault-tab-2', 'live-tab-2']);
    expect(toLiveGroup?.vault.map((item) => item.id)).toEqual(['vault-tab-1', 'vault-group-1']);
    const remainingVaultGroup = toLiveGroup?.vault[1] as VaultIsland;
    expect(remainingVaultGroup.tabs.map((tab) => tab.id)).toEqual(['vault-tab-3']);

    const groupDrag: ActiveDragInfo = { kind: 'island', id: 'live-group-1', sourcePanel: 'live', rootId: 'live-group-1' };
    const groupToVault = buildDragPreview(islands, vault, groupDrag, {
      panel: 'vault',
      containerId: 'root',
      index: 1,
    });
    expect(groupToVault?.islands.map((item) => item.id)).toEqual(['live-tab-3']);
    expect(groupToVault?.vault.map((item) => item.id)).toEqual(['vault-tab-1', 'live-group-1', 'vault-group-1']);
    const previewIsland = groupToVault?.vault[1];
    expect(previewIsland && 'tabs' in previewIsland ? previewIsland.tabs.map((tab) => tab.id) : []).toEqual(['live-tab-1', 'live-tab-2']);

    expect(buildDragPreview(islands, vault, groupDrag, {
      panel: 'vault',
      containerId: 'vault-group-1',
      index: 0,
    })).toBeNull();
  });
});

describe('live preview targeting remains stable while the preview moves rows', () => {
  type PreviewState = { islands: LiveItem[]; vault: VaultItem[] } | null;

  // Simple layout model: root gap 8, tab 40 tall, group header 30, inner tab 36 with gap 4.
  const layoutGeometry = (panel: 'live', islands: LiveItem[]): PanelGeometry => {
    const renderedRoot: RenderedRootItem[] = [];
    let y = 0;
    for (const item of islands) {
      if ('tabs' in item) {
        const top = y;
        const tabs = item.collapsed
          ? undefined
          : item.tabs.map((tab, i) => {
              const tabTop = top + 30 + 4 + i * (36 + 4);
              return { id: String(tab.id), rect: rect(8, tabTop, 392, tabTop + 36) };
            });
        const height = item.collapsed ? 30 : 30 + 8 + item.tabs.length * 36 + Math.max(0, item.tabs.length - 1) * 4;
        renderedRoot.push({ id: String(item.id), isIsland: true, collapsed: item.collapsed, rect: rect(0, top, 400, top + height), tabs });
        y = top + height + 8;
      } else {
        renderedRoot.push({ id: String(item.id), isIsland: false, collapsed: false, rect: rect(0, y, 400, y + 40) });
        y += 48;
      }
    }
    return makeGeometry(renderedRoot, islands.map((item) => String(item.id)));
  };

  const movePointer = (
    islands: LiveItem[],
    active: ActiveDragInfo,
    y: number
  ): { target: DragTarget | null; preview: PreviewState } => {
    const target = resolveDragTarget(layoutGeometry('live', islands), point(200, y), active);
    const preview = buildDragPreview(islands, [], active, target);
    return { target, preview };
  };

  it('enters a group at 1px above its drawn bottom border with no extra travel', () => {
    const islands: LiveItem[] = [makeIsland(1, [makeTab(1, 1), makeTab(2, 1)]), makeTab(3, -1, 2)];
    const active = activeTab('live-tab-3', 'live-tab-3');
    const root = layoutGeometry('live', islands);
    const groupBottom = root.renderedRoot[0].rect.bottom;
    const atBorder = movePointer(islands, active, groupBottom - 1);
    expect(atBorder.target).toEqual({ panel: 'live', containerId: 'live-group-1', index: 2 });

    // Re-resolve with the preview drawn: the target must stay in the group.
    const again = movePointer(atBorder.preview?.islands ?? islands, active, groupBottom - 1);
    expect(again.target).toEqual({ panel: 'live', containerId: 'live-group-1', index: 2 });
  });

  it('exits a group below its drawn border without overshooting the next root tab', () => {
    const islands: LiveItem[] = [makeIsland(1, [makeTab(1, 1), makeTab(2, 1)]), makeTab(3, -1, 2)];
    const active = activeTab('live-tab-2', 'live-group-1');
    const root = layoutGeometry('live', islands);
    const groupBottom = root.renderedRoot[0].rect.bottom;

    const inside = movePointer(islands, active, groupBottom - 1);
    expect(inside.target).toEqual({ panel: 'live', containerId: 'live-group-1', index: 1 });

    const justBelow = movePointer(islands, active, groupBottom + 1);
    expect(justBelow.target).toEqual({ panel: 'live', containerId: 'root', index: 1 });

    // With the preview showing the tab at the root slot, the target stays there.
    const previewIslands = justBelow.preview?.islands ?? islands;
    expect(previewIslands.map((item) => item.id)).toEqual(['live-group-1', 'live-tab-2', 'live-tab-3']);
    const held = movePointer(previewIslands, active, groupBottom + 1);
    expect(held.target).toEqual({ panel: 'live', containerId: 'root', index: 1 });

    // Jitter around the held position does not change the target.
    for (const delta of [-3, -2, -1, 0, 1, 2, 3]) {
      expect(movePointer(previewIslands, active, groupBottom + 1 + delta).target).toEqual({
        panel: 'live',
        containerId: 'root',
        index: 1,
      });
    }

    // Moving down past the drawn midpoint of the next tab moves the target after it.
    const heldGeometry = layoutGeometry('live', previewIslands);
    const nextTab = heldGeometry.renderedRoot[2];
    const belowMid = movePointer(previewIslands, active, (nextTab.rect.top + nextTab.rect.bottom) / 2 + 1);
    expect(belowMid.target).toEqual({ panel: 'live', containerId: 'root', index: 2 });
  });

  it('does not flip back and forth when the pointer sweeps 1px at a time with preview applied', () => {
    const islands: LiveItem[] = [makeIsland(1, [makeTab(1, 1), makeTab(2, 1)]), makeTab(3, -1, 2), makeTab(4, -1, 3)];
    const active = activeTab('live-tab-2', 'live-group-1');
    let current: LiveItem[] = islands;
    let previousOrdinal = -1;
    for (let y = 10; y <= 260; y += 1) {
      const result = movePointer(current, active, y);
      expect(result.target).not.toBeNull();
      const target = result.target as DragTarget;
      const ordinal = target.containerId === 'live-group-1'
        ? target.index
        : target.index === 0 ? 0 : target.index === 1 ? 2 : target.index === 2 ? 3 : 4;
      expect(ordinal).toBeGreaterThanOrEqual(previousOrdinal);
      previousOrdinal = ordinal;
      current = result.preview?.islands ?? current;
    }
    expect(previousOrdinal).toBe(4);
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

  it('targets the hovered slot for cross-panel keyboard drops', () => {
    const vaultGroup: VaultIsland = makeVaultIsland('vault-group-1', [
      makeVaultTab('vault-tab-1'),
      makeVaultTab('vault-tab-2', 2),
    ]);
    const vaultTab = makeVaultTab('vault-tab-3', 3);
    const vaultList: VaultItem[] = [vaultGroup, vaultTab];
    const liveTab = activeTab('live-tab-3', 'live-tab-3');
    // Expanded group: join at the group end.
    expect(resolveKeyboardDragTarget(islands, vaultList, liveTab, 'vault-group-1')).toEqual({
      panel: 'vault',
      containerId: 'vault-group-1',
      index: 2,
    });
    // Tab inside a group: insert before that tab.
    expect(resolveKeyboardDragTarget(islands, vaultList, liveTab, 'vault-tab-2')).toEqual({
      panel: 'vault',
      containerId: 'vault-group-1',
      index: 1,
    });
    // Root tab: insert before that tab, not at the end of the panel.
    expect(resolveKeyboardDragTarget(islands, vaultList, liveTab, 'vault-tab-3')).toEqual({
      panel: 'vault',
      containerId: 'root',
      index: 1,
    });
    // Collapsed group: root slot before the group.
    const collapsedVault: VaultItem[] = [{ ...vaultGroup, collapsed: true }, vaultTab];
    expect(resolveKeyboardDragTarget(islands, collapsedVault, liveTab, 'vault-group-1')).toEqual({
      panel: 'vault',
      containerId: 'root',
      index: 0,
    });
    expect(resolveKeyboardDragTarget(islands, collapsedVault, liveTab, 'vault-tab-2')).toEqual({
      panel: 'vault',
      containerId: 'root',
      index: 0,
    });
    // Islands always target the root slot of the hovered root item.
    const islandActive = activeIsland('live-group-10');
    expect(resolveKeyboardDragTarget(islands, vaultList, islandActive, 'vault-group-1')).toEqual({
      panel: 'vault',
      containerId: 'root',
      index: 0,
    });
    expect(resolveKeyboardDragTarget(islands, vaultList, islandActive, 'vault-tab-2')).toEqual({
      panel: 'vault',
      containerId: 'root',
      index: 0,
    });
    expect(resolveKeyboardDragTarget(islands, vaultList, islandActive, 'vault-tab-3')).toEqual({
      panel: 'vault',
      containerId: 'root',
      index: 1,
    });
  });

  it('handles vault drags inside vault and targets live slots over items', () => {
    const liveGroup = makeIsland(10, [makeTab(1, 10, 0), makeTab(2, 10, 1)]);
    const liveRootTab = makeTab(3, -1, 2);
    const liveList: LiveItem[] = [liveGroup, liveRootTab];
    const activeVault = activeTab('vault-tab-1', 'vault-tab-1', 'vault');
    expect(resolveKeyboardDragTarget(liveList, vault, activeVault, 'live-group-10')).toEqual({
      panel: 'live',
      containerId: 'live-group-10',
      index: 2,
    });
    expect(resolveKeyboardDragTarget(liveList, vault, activeVault, 'live-tab-2')).toEqual({
      panel: 'live',
      containerId: 'live-group-10',
      index: 1,
    });
    expect(resolveKeyboardDragTarget(liveList, vault, activeVault, 'live-tab-3')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
    expect(resolveKeyboardDragTarget(islands, vault, activeVault, 'live-tab-3')).toEqual({
      panel: 'live',
      containerId: 'root',
      index: 1,
    });
    expect(resolveKeyboardDragTarget(islands, vault, activeVault, 'live-tab-1')).toEqual({
      panel: 'live',
      containerId: 'live-group-10',
      index: 0,
    });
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
