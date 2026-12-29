import type { LiveItem, Tab, UniversalId, VaultItem, VaultTab } from '../../types/index';

export type DragPanel = 'live' | 'vault';
export type DragItemKind = 'tab' | 'island';

export interface DragTarget {
  panel: DragPanel;
  /** 'root' or the group's UniversalId */
  containerId: UniversalId | 'root';
  /** Post-removal insertion index within containerId */
  index: number;
  zone?: 'create-island' | 'bottom';
}

export interface ActiveDragInfo {
  kind: DragItemKind;
  id: string;
  sourcePanel: DragPanel;
  /** Active id when drag started at root, or owning group id for a nested tab. */
  rootId: string;
}

export interface DragRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DragPoint {
  x: number;
  y: number;
}

export interface DragPreview {
  islands: LiveItem[];
  vault: VaultItem[];
}

export interface RenderedTab {
  id: string;
  rect: DragRect;
}

export interface RenderedRootItem {
  id: string;
  isIsland: boolean;
  collapsed: boolean;
  rect: DragRect;
  tabs?: RenderedTab[];
}

export interface PanelGeometry {
  panel: DragPanel;
  /** Full snapshot root order (not only rendered rows). */
  rootIds: string[];
  renderedRoot: RenderedRootItem[];
  panelRect: DragRect;
  scrollRect: DragRect;
  bottomRect?: DragRect;
  createIslandRect?: DragRect;
}

const ZERO_GAP_SEAM_HALF_PX = 2;
const ZERO_GAP_SEAM_TOLERANCE_PX = 0.75;

const midpointY = (rect: DragRect): number => (rect.top + rect.bottom) / 2;

export const rectFromDom = (rect: DOMRect): DragRect => ({
  left: rect.left,
  top: rect.top,
  right: rect.right,
  bottom: rect.bottom,
});

export const pointInRect = (point: DragPoint, rect: DragRect, margin = 0): boolean => (
  point.x >= rect.left - margin &&
  point.x <= rect.right + margin &&
  point.y >= rect.top - margin &&
  point.y <= rect.bottom + margin
);

/** Half-open vertical containment: the bottom edge belongs to the region below. */
const pointInsideItem = (point: DragPoint, rect: DragRect): boolean => (
  point.x >= rect.left &&
  point.x <= rect.right &&
  point.y >= rect.top &&
  point.y < rect.bottom
);

export const targetsEqual = (a: DragTarget | null, b: DragTarget | null): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.panel === b.panel &&
    String(a.containerId) === String(b.containerId) &&
    a.index === b.index &&
    (a.zone ?? '') === (b.zone ?? '')
  );
};

/**
 * Root ids in the current list without the active item. Works for root tabs,
 * root islands, and nested tabs (their id is not a root id). Also handles a
 * cross-panel preview where the active item sits at a root or group slot.
 */
export const getRemainingRootIds = (geometry: PanelGeometry, active: ActiveDragInfo): string[] => {
  return geometry.rootIds.filter((id) => id !== active.id);
};

interface RootResolutionContext {
  geometry: PanelGeometry;
  point: DragPoint;
  renderedRemaining: RenderedRootItem[];
  remainingIndex: Map<string, number>;
  remainingRootIds: string[];
}

const resolveRootMidpoint = (ctx: RootResolutionContext): DragTarget | null => {
  const { geometry, point, renderedRemaining, remainingIndex, remainingRootIds } = ctx;
  if (renderedRemaining.length === 0) {
    if (remainingRootIds.length === 0) {
      return { panel: geometry.panel, containerId: 'root', index: 0 };
    }
    return null;
  }
  for (const item of renderedRemaining) {
    if (point.y < midpointY(item.rect)) {
      return {
        panel: geometry.panel,
        containerId: 'root',
        index: remainingIndex.get(item.id) ?? 0,
      };
    }
  }
  const last = renderedRemaining[renderedRemaining.length - 1];
  return {
    panel: geometry.panel,
    containerId: 'root',
    index: (remainingIndex.get(last.id) ?? 0) + 1,
  };
};

export function resolveDragTarget(
  geometry: PanelGeometry,
  point: DragPoint,
  active: ActiveDragInfo,
  originalRootIds: string[] = geometry.rootIds
): DragTarget | null {
  if (!pointInRect(point, geometry.panelRect)) return null;

  const remainingRootIds = getRemainingRootIds(geometry, active);
  const remainingIndex = new Map(remainingRootIds.map((id, index) => [id, index]));

  // Priority zones
  if (
    geometry.panel === 'live' &&
    geometry.createIslandRect &&
    active.kind === 'tab' &&
    active.sourcePanel === 'live' &&
    pointInRect(point, geometry.createIslandRect)
  ) {
    return {
      panel: 'live',
      containerId: 'root',
      index: remainingRootIds.length,
      zone: 'create-island',
    };
  }

  if (geometry.bottomRect && pointInRect(point, geometry.bottomRect)) {
    return {
      panel: geometry.panel,
      containerId: 'root',
      index: remainingRootIds.length,
      zone: 'bottom',
    };
  }

  // Zero-gap seam between consecutive expanded groups (tabGap 0): keep the root
  // slot between them reachable with a small band around their shared border.
  for (let i = 0; i < geometry.renderedRoot.length - 1; i += 1) {
    const current = geometry.renderedRoot[i];
    const next = geometry.renderedRoot[i + 1];
    if (!current.isIsland || current.collapsed || !next.isIsland || next.collapsed) continue;
    if (active.id === current.id || active.id === next.id) continue;
    const gap = next.rect.top - current.rect.bottom;
    if (gap > ZERO_GAP_SEAM_TOLERANCE_PX) continue;
    const boundary = (current.rect.bottom + next.rect.top) / 2;
    if (
      Math.abs(point.y - boundary) <= ZERO_GAP_SEAM_HALF_PX &&
      point.x >= current.rect.left &&
      point.x <= current.rect.right
    ) {
      const nextIndex = remainingIndex.get(next.id);
      if (nextIndex !== undefined) {
        return { panel: geometry.panel, containerId: 'root', index: nextIndex };
      }
    }
  }

  const renderedRemaining = geometry.renderedRoot.filter((item) => remainingIndex.has(item.id));

  if (active.kind === 'tab') {
    // Inside an expanded group's tab area: count remaining tab midpoints above the
    // pointer. The group header above the first tab is not part of the tab area;
    // there the pointer always resolves to the root slot before the group. This
    // keeps the seam between touching groups stable and prevents a preview tab
    // that leaves the group from re-entering it when the group shrinks upward
    // under a stationary pointer.
    for (const item of geometry.renderedRoot) {
      if (!item.isIsland || item.collapsed || !item.tabs) continue;
      if (!pointInsideItem(point, item.rect)) continue;
      const firstTab = item.tabs[0];
      if (firstTab && point.y < firstTab.rect.top) {
        const rootIndex = remainingIndex.get(item.id);
        if (rootIndex !== undefined) {
          return { panel: geometry.panel, containerId: 'root', index: rootIndex };
        }
        continue;
      }
      const remainingTabs = item.tabs.filter((tab) => tab.id !== active.id);
      let index = 0;
      for (const tab of remainingTabs) {
        if (point.y > midpointY(tab.rect)) {
          index += 1;
        } else {
          break;
        }
      }
      return { panel: geometry.panel, containerId: item.id, index };
    }

    return resolveRootMidpoint({
      geometry,
      point,
      renderedRemaining,
      remainingIndex,
      remainingRootIds,
    });
  }

  // Island drags: root only. Inside another root item, insert before/after by the
  // original drag direction (array-move slot) so grabbing a tall group's header
  // reorders groups with a small movement. The original order is fixed for the
  // whole drag, so this rule cannot flip back and forth as the preview moves.
  const activeRootFullIndex = originalRootIds.indexOf(active.rootId);
  for (const item of renderedRemaining) {
    if (!pointInsideItem(point, item.rect)) continue;
    const targetIndex = remainingIndex.get(item.id);
    if (targetIndex === undefined) continue;
    const itemFullIndex = originalRootIds.indexOf(item.id);
    const insertAfter =
      activeRootFullIndex !== -1 &&
      itemFullIndex !== -1 &&
      activeRootFullIndex < itemFullIndex;
    return {
      panel: geometry.panel,
      containerId: 'root',
      index: insertAfter ? targetIndex + 1 : targetIndex,
    };
  }

  return resolveRootMidpoint({
    geometry,
    point,
    renderedRemaining,
    remainingIndex,
    remainingRootIds,
  });
}

export function findPanelAtPoint(point: DragPoint): DragPanel | null {
  if (typeof document === 'undefined') return null;
  const vaultEl = document.getElementById('vault-dropzone');
  if (vaultEl) {
    if (pointInRect(point, rectFromDom(vaultEl.getBoundingClientRect()))) return 'vault';
  }
  const liveEl = document.getElementById('live-dropzone');
  if (liveEl) {
    if (pointInRect(point, rectFromDom(liveEl.getBoundingClientRect()))) return 'live';
  }
  return null;
}

export function readDragGeometry(panel: DragPanel, rootIds: string[]): PanelGeometry | null {
  if (typeof document === 'undefined') return null;
  const panelEl = document.getElementById(panel === 'live' ? 'live-dropzone' : 'vault-dropzone');
  if (!panelEl) return null;

  const panelRect = rectFromDom(panelEl.getBoundingClientRect());
  const scrollEl = panelEl.querySelector<HTMLElement>('[data-drop-scroll]');
  const scrollRect = rectFromDom((scrollEl ?? panelEl).getBoundingClientRect());

  const bottomEl = document.getElementById(panel === 'live' ? 'live-bottom' : 'vault-bottom');
  const bottomRect = bottomEl ? rectFromDom(bottomEl.getBoundingClientRect()) : undefined;

  const createEl = document.getElementById('new-island-dropzone');
  const createIslandRect = panel === 'live' && createEl
    ? rectFromDom(createEl.getBoundingClientRect())
    : undefined;

  const rows = Array.from(panelEl.querySelectorAll<HTMLElement>('[data-root-item-id]'));
  const renderedRoot: RenderedRootItem[] = [];
  for (const row of rows) {
    const id = row.dataset.rootItemId;
    if (!id) continue;
    const visual = row.firstElementChild as HTMLElement | null;
    if (!visual) continue;
    const rect = rectFromDom(visual.getBoundingClientRect());
    const isIsland = visual.hasAttribute('data-island-id');
    const collapsed = isIsland && visual.getAttribute('data-collapsed') === 'true';
    let tabs: RenderedTab[] | undefined;
    if (isIsland && !collapsed) {
      const tabEls = Array.from(visual.querySelectorAll<HTMLElement>('[data-tab-id]'));
      tabs = tabEls
        .map((el) => ({ id: el.getAttribute('data-tab-id') ?? '', rect: rectFromDom(el.getBoundingClientRect()) }))
        .filter((tab) => tab.id !== '')
        .sort((a, b) => a.rect.top - b.rect.top);
    }
    renderedRoot.push({ id, isIsland, collapsed, rect, tabs });
  }
  renderedRoot.sort((a, b) => a.rect.top - b.rect.top);

  return {
    panel,
    rootIds,
    renderedRoot,
    panelRect,
    scrollRect,
    bottomRect,
    createIslandRect,
  };
}

type RootLike = LiveItem | VaultItem;

const locateInList = (
  list: RootLike[],
  id: string
): { containerId: 'root' | UniversalId; index: number } | null => {
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item) continue;
    if (String(item.id) === id) return { containerId: 'root', index: i };
    if ('tabs' in item && Array.isArray(item.tabs)) {
      const tabIndex = item.tabs.findIndex((tab) => String(tab.id) === id);
      if (tabIndex !== -1) return { containerId: item.id, index: tabIndex };
    }
  }
  return null;
};

const getContainerItems = (
  list: RootLike[],
  containerId: UniversalId | 'root'
): Array<{ id: UniversalId }> | null => {
  if (containerId === 'root') return list;
  const group = list.find((item) => String(item.id) === String(containerId));
  if (group && 'tabs' in group && Array.isArray(group.tabs)) return group.tabs;
  return null;
};

function applyDragTargetToList(
  list: RootLike[],
  activeId: string,
  target: DragTarget
): RootLike[] | null {
  const located = locateInList(list, activeId);
  if (!located) return null;

  const targetValid = target.containerId === 'root' || list.some(
    (item) => String(item.id) === String(target.containerId) && 'tabs' in item
  );
  if (!targetValid) return null;

  const cloned: RootLike[] = list.map((item) => {
    if (item && 'tabs' in item && Array.isArray(item.tabs)) {
      return { ...item, tabs: [...item.tabs] } as RootLike;
    }
    return item;
  });

  const sourceArr = getContainerItems(cloned, located.containerId);
  if (!sourceArr) return null;
  const sourceIndex = sourceArr.findIndex((item) => String(item.id) === activeId);
  if (sourceIndex === -1) return null;
  const [moved] = sourceArr.splice(sourceIndex, 1);
  if (!moved) return null;

  const targetArr = getContainerItems(cloned, target.containerId);
  if (!targetArr) return null;
  const clamped = Math.max(0, Math.min(target.index, targetArr.length));
  targetArr.splice(clamped, 0, moved);
  return cloned;
}

export function applyDragTargetToLive(
  islands: LiveItem[],
  activeId: string | number,
  target: DragTarget
): LiveItem[] | null {
  const result = applyDragTargetToList(islands, String(activeId), target);
  return result as LiveItem[] | null;
}

export function applyDragTargetToVault(
  vault: VaultItem[],
  activeId: string | number,
  target: DragTarget
): VaultItem[] | null {
  const result = applyDragTargetToList(vault, String(activeId), target);
  return result as VaultItem[] | null;
}

const cloneRootList = (list: RootLike[]): RootLike[] => list.map((item) => {
  if (item && 'tabs' in item && Array.isArray(item.tabs)) {
    return { ...item, tabs: [...item.tabs] } as RootLike;
  }
  return item;
});

/** Insert a cross-panel preview item at a root or expanded-group slot. */
function insertPreviewItem<T extends RootLike>(
  list: T[],
  item: T,
  kind: DragItemKind,
  target: DragTarget
): T[] | null {
  if (target.containerId !== 'root' && kind === 'island') return null;
  const cloned = list.map((entry) => {
    if (entry && 'tabs' in entry && Array.isArray(entry.tabs)) {
      return { ...entry, tabs: [...entry.tabs] } as T;
    }
    return entry;
  });
  if (target.containerId === 'root') {
    const index = Math.max(0, Math.min(target.index, cloned.length));
    cloned.splice(index, 0, item);
    return cloned;
  }
  const groupIndex = cloned.findIndex((entry) => String(entry.id) === String(target.containerId));
  const group = groupIndex === -1 ? undefined : cloned[groupIndex];
  if (!group || !('tabs' in group) || !Array.isArray(group.tabs)) return null;
  const tabs = [...group.tabs];
  const index = Math.max(0, Math.min(target.index, tabs.length));
  tabs.splice(index, 0, item as unknown as (typeof tabs)[number]);
  cloned[groupIndex] = { ...group, tabs } as T;
  return cloned;
}

const removeFromRootList = (list: RootLike[], activeId: string): RootLike[] | null => {
  const located = locateInList(list, activeId);
  if (!located) return null;
  const cloned = cloneRootList(list);
  const container = getContainerItems(cloned, located.containerId);
  if (!container) return null;
  const index = container.findIndex((item) => String(item.id) === activeId);
  if (index === -1) return null;
  container.splice(index, 1);
  return cloned;
};

const previewVaultTab = (tab: Tab): VaultTab => ({
  id: tab.id,
  title: tab.title,
  url: tab.url,
  favicon: tab.favicon,
  savedAt: 0,
  originalId: tab.id,
  wasPinned: tab.pinned,
  wasMuted: tab.muted,
});

const previewVaultItem = (item: LiveItem): VaultItem => {
  if ('tabs' in item) {
    return {
      ...item,
      tabs: item.tabs.map(previewVaultTab),
      savedAt: 0,
      originalId: item.id,
    };
  }
  return previewVaultTab(item);
};

const previewLiveTab = (tab: VaultTab): Tab => ({
  id: tab.id,
  title: tab.title,
  url: tab.url,
  favicon: tab.favicon,
  active: false,
  discarded: false,
  pinned: tab.wasPinned,
  muted: tab.wasMuted,
  groupId: -1,
  windowId: -1,
  index: -1,
});

const previewLiveItem = (item: VaultItem): LiveItem => {
  if ('tabs' in item) {
    return {
      ...item,
      tabs: item.tabs.map(previewLiveTab),
    };
  }
  return previewLiveTab(item);
};

/**
 * Build the list order shown while dragging. The active item is removed from
 * its source list and inserted at the target slot in either panel. Returns
 * null when the drag has no visual preview (no target, or the create-island
 * zone).
 */
export function buildDragPreview(
  islands: LiveItem[],
  vault: VaultItem[],
  active: ActiveDragInfo,
  target: DragTarget | null
): DragPreview | null {
  if (!target || target.zone === 'create-island') return null;
  const sourceList: RootLike[] = active.sourcePanel === 'live' ? islands : vault;
  const located = locateInList(sourceList, active.id);
  if (!located) return null;

  if (target.panel === active.sourcePanel) {
    if (active.sourcePanel === 'live') {
      const nextIslands = applyDragTargetToLive(islands, active.id, target);
      return nextIslands ? { islands: nextIslands, vault } : null;
    }
    const nextVault = applyDragTargetToVault(vault, active.id, target);
    return nextVault ? { islands, vault: nextVault } : null;
  }

  const sourceItem = located.containerId === 'root'
    ? sourceList[located.index]
    : (() => {
        const container = getContainerItems(sourceList, located.containerId);
        return container ? container[located.index] : undefined;
      })();
  if (!sourceItem) return null;
  const activeItem = sourceItem as RootLike;

  const sourceWithout = removeFromRootList(sourceList, active.id);
  if (!sourceWithout) return null;

  if (target.panel === 'live') {
    const previewItem = previewLiveItem(activeItem as VaultItem);
    const nextIslands = insertPreviewItem(islands, previewItem as LiveItem, active.kind, target);
    if (!nextIslands) return null;
    return { islands: nextIslands, vault: sourceWithout as VaultItem[] };
  }

  const previewItem = previewVaultItem(activeItem as LiveItem);
  const nextVault = insertPreviewItem(vault, previewItem as VaultItem, active.kind, target);
  if (!nextVault) return null;
  return { islands: sourceWithout as LiveItem[], vault: nextVault };
}

export function computeLiveFlatIndex(islands: LiveItem[], tabId: string | number): number | null {
  const id = String(tabId);
  let offset = 0;
  for (const item of islands) {
    if (!item) continue;
    if ('tabs' in item && Array.isArray(item.tabs)) {
      const index = item.tabs.findIndex((tab) => String(tab.id) === id);
      if (index !== -1) return offset + index;
      offset += item.tabs.length;
    } else {
      if (String(item.id) === id) return offset;
      offset += 1;
    }
  }
  return null;
}

export function computeLiveIslandFlatIndex(islands: LiveItem[], islandId: string | number): number | null {
  const id = String(islandId);
  let offset = 0;
  for (const item of islands) {
    if (!item) continue;
    const isIsland = 'tabs' in item && Array.isArray(item.tabs);
    if (isIsland && String(item.id) === id) return offset;
    offset += isIsland ? item.tabs.length : 1;
  }
  return null;
}

const getItemAtLocation = (
  list: RootLike[],
  containerId: 'root' | UniversalId,
  index: number
): RootLike | Tab | null => {
  if (containerId === 'root') return list[index] ?? null;
  const group = list.find((item) => String(item.id) === String(containerId));
  if (group && 'tabs' in group && Array.isArray(group.tabs)) {
    return group.tabs[index] ?? null;
  }
  return null;
};

const getRootIndexForContainer = (list: RootLike[], containerId: 'root' | UniversalId): number => {
  if (containerId === 'root') return -1;
  return list.findIndex((item) => String(item.id) === String(containerId));
};

export function resolveKeyboardDragTarget(
  islands: LiveItem[],
  vault: VaultItem[],
  active: ActiveDragInfo,
  overId: string | number
): DragTarget | null {
  const overStr = String(overId);
  if (overStr === active.id) return null;

  const remainingList = active.sourcePanel === 'live' ? islands : vault;
  const activeIsRootItem = active.id === active.rootId;
  const remainingSourceRoot = activeIsRootItem
    ? remainingList.filter((item) => String(item.id) !== active.id)
    : [...remainingList];

  if (overStr === 'create-island-dropzone') {
    if (active.kind === 'tab' && active.sourcePanel === 'live') {
      return {
        panel: 'live',
        containerId: 'root',
        index: remainingSourceRoot.length,
        zone: 'create-island',
      };
    }
    return { panel: 'live', containerId: 'root', index: islands.length };
  }
  if (overStr === 'live-panel-dropzone' || overStr === 'live-bottom') {
    if (active.sourcePanel === 'live') {
      return { panel: 'live', containerId: 'root', index: remainingSourceRoot.length };
    }
    return { panel: 'live', containerId: 'root', index: islands.length };
  }
  if (overStr === 'vault-dropzone' || overStr === 'vault-bottom') {
    if (active.sourcePanel === 'vault') {
      return { panel: 'vault', containerId: 'root', index: remainingSourceRoot.length };
    }
    return { panel: 'vault', containerId: 'root', index: vault.length };
  }

  const overLive = locateInList(islands, overStr);
  const overVault = overLive ? null : locateInList(vault, overStr);
  const overLoc = overLive ?? overVault;
  if (!overLoc) return null;

  const overPanel: DragPanel = overLive ? 'live' : 'vault';
  const overList: RootLike[] = overLive ? islands : vault;
  const overItem = getItemAtLocation(overList, overLoc.containerId, overLoc.index);
  if (!overItem) return null;
  const overIsGroup = 'tabs' in overItem && Array.isArray(overItem.tabs);

  if (overPanel !== active.sourcePanel) {
    // Cross-panel keyboard drops use the hovered item's slot in the destination:
    // islands stay at the root, tabs can join an expanded group or target a tab slot.
    if (active.kind === 'island') {
      const rootIndex = overLoc.containerId === 'root'
        ? overLoc.index
        : getRootIndexForContainer(overList, overLoc.containerId);
      return { panel: overPanel, containerId: 'root', index: rootIndex };
    }
    if (overLoc.containerId === 'root' && overIsGroup) {
      const group = overItem;
      const tabList = 'tabs' in group && Array.isArray(group.tabs) ? group.tabs : [];
      if (!group.collapsed) {
        return { panel: overPanel, containerId: group.id, index: tabList.length };
      }
      return { panel: overPanel, containerId: 'root', index: overLoc.index };
    }
    if (overLoc.containerId === 'root') {
      return { panel: overPanel, containerId: 'root', index: overLoc.index };
    }
    const parent = overList.find((item) => String(item.id) === String(overLoc.containerId));
    if (!parent || !('tabs' in parent) || !Array.isArray(parent.tabs)) return null;
    if (parent.collapsed) {
      const rootIndex = getRootIndexForContainer(overList, overLoc.containerId);
      return { panel: overPanel, containerId: 'root', index: rootIndex };
    }
    const remainingTabs = parent.tabs.filter((tab) => String(tab.id) !== active.id);
    const overRemainingTabIndex = remainingTabs.findIndex((tab) => String(tab.id) === overStr);
    if (overRemainingTabIndex === -1) return null;
    return { panel: overPanel, containerId: overLoc.containerId, index: overRemainingTabIndex };
  }

  const overRootId = overLoc.containerId === 'root'
    ? String(overItem.id)
    : String(overLoc.containerId);
  const overRootIndex = overLoc.containerId === 'root'
    ? overLoc.index
    : getRootIndexForContainer(overList, overLoc.containerId);
  const activeRootIndex = getRootIndexForContainer(overList, active.rootId);

  const remainingRootIds = remainingSourceRoot.map((item) => String(item.id));
  const overRemainingRootIndex = remainingRootIds.indexOf(overRootId);

  if (active.kind === 'island') {
    if (overRemainingRootIndex === -1) return null;
    if (!overIsGroup && overLoc.containerId !== 'root') return null;
    const insertAfter = activeRootIndex !== -1 && activeRootIndex < overRootIndex;
    return {
      panel: overPanel,
      containerId: 'root',
      index: insertAfter ? overRemainingRootIndex + 1 : overRemainingRootIndex,
    };
  }

  // Active is a tab.
  if (overLoc.containerId === 'root' && overIsGroup) {
    const group = overItem;
    if (String(group.id) === active.rootId) return null;
    const tabList = 'tabs' in group && Array.isArray(group.tabs) ? group.tabs : [];
    if (!group.collapsed) {
      const remainingTabs = tabList.filter((tab) => String(tab.id) !== active.id);
      return { panel: overPanel, containerId: group.id, index: remainingTabs.length };
    }
    if (overRemainingRootIndex === -1) return null;
    const insertAfter = activeRootIndex !== -1 && activeRootIndex < overRootIndex;
    return {
      panel: overPanel,
      containerId: 'root',
      index: insertAfter ? overRemainingRootIndex + 1 : overRemainingRootIndex,
    };
  }

  if (overLoc.containerId === 'root') {
    // Over a root tab.
    if (overRemainingRootIndex === -1) return null;
    const insertAfter = activeRootIndex !== -1 && activeRootIndex < overRootIndex;
    return {
      panel: overPanel,
      containerId: 'root',
      index: insertAfter ? overRemainingRootIndex + 1 : overRemainingRootIndex,
    };
  }

  // Over a tab inside a group.
  const containerId = overLoc.containerId;
  const parent = overList.find((item) => String(item.id) === String(containerId));
  if (!parent || !('tabs' in parent) || !Array.isArray(parent.tabs)) return null;
  const tabs = parent.tabs;
  const activeInGroup = active.rootId === String(containerId) && active.id !== active.rootId;
  const remainingTabs = tabs.filter((tab) => String(tab.id) !== active.id);
  const overRemainingTabIndex = remainingTabs.findIndex((tab) => String(tab.id) === overStr);
  if (overRemainingTabIndex === -1) return null;

  let insertAfter: boolean;
  if (activeInGroup) {
    const activeTabIndex = tabs.findIndex((tab) => String(tab.id) === active.id);
    insertAfter = activeTabIndex !== -1 && activeTabIndex < overLoc.index;
  } else {
    const groupRootIndex = getRootIndexForContainer(overList, containerId);
    insertAfter = activeRootIndex !== -1 && activeRootIndex < groupRootIndex;
  }
  return {
    panel: overPanel,
    containerId,
    index: insertAfter ? overRemainingTabIndex + 1 : overRemainingTabIndex,
  };
}
