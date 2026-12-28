import { tabService } from './tabService';
import { logger } from '../utils/logger';
import {
  buildWindowImportPlan,
  type TransferItem,
  type TransferRestoreSettings,
  type TransferTab,
  type WindowImportPlan
} from '../utils/transferFormat';

export type WindowImportDestination = 'current-window' | 'new-window';

export interface WindowImportOptions {
  destination: WindowImportDestination;
  windowId?: number | null;
  settings: TransferRestoreSettings;
}

export interface WindowImportResult {
  windowId: number | null;
  addedTabs: number;
  addedGroups: number;
  plannedTabs: number;
  plannedGroups: number;
  skippedUnsupportedTabs: number;
  skippedGroups: number;
  extractedPinnedTabs: number;
  partial: boolean;
  issues: string[];
}

interface WindowRunCounters {
  failedTabs: number;
  failedGroups: number;
  pinFailures: number;
  muteFailures: number;
  discardFailures: number;
  collapseFailures: number;
}

interface SeedTab {
  stepIndex: number;
  tabIndex: number;
  tab: TransferTab;
}

interface PendingDiscard {
  tabId: number;
  title: string;
}

function createCounters(): WindowRunCounters {
  return {
    failedTabs: 0,
    failedGroups: 0,
    pinFailures: 0,
    muteFailures: 0,
    discardFailures: 0,
    collapseFailures: 0
  };
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function buildIssues(counters: WindowRunCounters): string[] {
  const issues: string[] = [];

  if (counters.failedTabs > 0) {
    issues.push(`${plural(counters.failedTabs, 'tab', 'tabs')} could not be opened and ${counters.failedTabs === 1 ? 'was' : 'were'} skipped.`);
  }
  if (counters.failedGroups > 0) {
    issues.push(`${plural(counters.failedGroups, 'group', 'groups')} could not be created; ${counters.failedGroups === 1 ? 'its tabs were' : 'their tabs were'} left ungrouped.`);
  }
  if (counters.pinFailures > 0) {
    issues.push(`${plural(counters.pinFailures, 'tab', 'tabs')} could not be pinned.`);
  }
  if (counters.muteFailures > 0) {
    issues.push(`${plural(counters.muteFailures, 'tab', 'tabs')} could not be muted.`);
  }
  if (counters.discardFailures > 0) {
    issues.push(`${plural(counters.discardFailures, 'tab', 'tabs')} could not be discarded.`);
  }
  if (counters.collapseFailures > 0) {
    issues.push(`${plural(counters.collapseFailures, 'group', 'groups')} could not be collapsed.`);
  }

  return issues;
}

function findFirstPlannedTab(plan: WindowImportPlan): SeedTab | null {
  for (let stepIndex = 0; stepIndex < plan.steps.length; stepIndex += 1) {
    const step = plan.steps[stepIndex];
    if (step.type === 'tab') {
      return { stepIndex, tabIndex: 0, tab: step.tab };
    }
    if (step.tabs.length > 0) {
      return { stepIndex, tabIndex: 0, tab: step.tabs[0] };
    }
  }
  return null;
}

async function applyPostCreateHints(
  tabId: number,
  tab: TransferTab,
  includePin: boolean,
  counters: WindowRunCounters,
  pendingDiscards: PendingDiscard[]
): Promise<void> {
  if (includePin && tab.pinned) {
    try {
      await tabService.pinTab(tabId);
    } catch (error) {
      counters.pinFailures += 1;
      logger.warn('TransferService', 'Could not pin imported tab:', error);
    }
  }

  if (tab.muted) {
    try {
      await tabService.muteTab(tabId);
    } catch (error) {
      counters.muteFailures += 1;
      logger.warn('TransferService', 'Could not mute imported tab:', error);
    }
  }

  if (tab.discarded) {
    pendingDiscards.push({ tabId, title: tab.title });
  }
}

interface CreateTabOutcome {
  tabId: number | null;
  added: boolean;
}

async function createImportedTab(
  windowId: number,
  tab: TransferTab,
  counters: WindowRunCounters,
  pendingDiscards: PendingDiscard[]
): Promise<CreateTabOutcome> {
  try {
    const created = await tabService.createTab({
      windowId,
      url: tab.url,
      active: false,
      pinned: tab.pinned === true
    });

    if (typeof created.id !== 'number') {
      counters.failedTabs += 1;
      return { tabId: null, added: false };
    }

    await applyPostCreateHints(created.id, tab, false, counters, pendingDiscards);
    return { tabId: created.id, added: true };
  } catch (error) {
    counters.failedTabs += 1;
    logger.warn('TransferService', `Could not open imported tab "${tab.title}":`, error);
    return { tabId: null, added: false };
  }
}

function buildEmptyResult(plan: WindowImportPlan, issues: string[], windowId: number | null = null): WindowImportResult {
  return {
    windowId,
    addedTabs: 0,
    addedGroups: 0,
    plannedTabs: plan.totalTabs,
    plannedGroups: plan.totalGroups,
    skippedUnsupportedTabs: plan.skippedUnsupportedTabs,
    skippedGroups: plan.skippedGroups,
    extractedPinnedTabs: plan.extractedPinnedTabs,
    partial: plan.totalTabs > 0 || plan.totalGroups > 0,
    issues
  };
}

export const transferService = {
  captureCurrentWindowId: async (): Promise<number | null> => {
    return tabService.getCurrentWindowId();
  },

  importToWindow: async (
    items: TransferItem[],
    options: WindowImportOptions
  ): Promise<WindowImportResult> => {
    const plan = buildWindowImportPlan(items, options.settings);

    if (plan.steps.length === 0 || plan.totalTabs === 0) {
      return buildEmptyResult(plan, ['No tabs in this import can be opened in a browser window.']);
    }

    const counters = createCounters();
    const pendingDiscards: PendingDiscard[] = [];
    let windowId: number | null = null;
    let seedPosition: SeedTab | null = null;
    let seedTabId: number | null = null;
    let addedTabs = 0;
    let addedGroups = 0;

    if (options.destination === 'new-window') {
      const firstTab = findFirstPlannedTab(plan);
      if (!firstTab) {
        return buildEmptyResult(plan, ['No tabs in this import can be opened in a browser window.']);
      }

      const createdWindow = await tabService.createWindowWithUrl(firstTab.tab.url);
      if (!createdWindow) {
        return buildEmptyResult(plan, ['A new browser window could not be created.']);
      }

      windowId = createdWindow.windowId;
      seedTabId = createdWindow.tabId;
      seedPosition = {
        stepIndex: firstTab.stepIndex,
        tabIndex: firstTab.tabIndex,
        tab: firstTab.tab
      };
      addedTabs += 1;
      await applyPostCreateHints(seedTabId, firstTab.tab, true, counters, pendingDiscards);
    } else {
      if (typeof options.windowId !== 'number' || !Number.isInteger(options.windowId) || options.windowId <= 0) {
        return buildEmptyResult(plan, ['The current browser window is no longer available.']);
      }
      windowId = options.windowId;
    }

    for (let stepIndex = 0; stepIndex < plan.steps.length; stepIndex += 1) {
      const step = plan.steps[stepIndex];

      if (step.type === 'tab') {
        if (seedPosition && stepIndex === seedPosition.stepIndex && seedPosition.tabIndex === 0) {
          continue;
        }

        const outcome = await createImportedTab(windowId, step.tab, counters, pendingDiscards);
        if (outcome.added) {
          addedTabs += 1;
        }
        continue;
      }

      const groupTabIds: number[] = [];

      for (let tabIndex = 0; tabIndex < step.tabs.length; tabIndex += 1) {
        const tab = step.tabs[tabIndex];

        if (
          seedPosition &&
          stepIndex === seedPosition.stepIndex &&
          tabIndex === seedPosition.tabIndex &&
          seedTabId !== null
        ) {
          groupTabIds.push(seedTabId);
          continue;
        }

        const outcome = await createImportedTab(windowId, tab, counters, pendingDiscards);
        if (outcome.added && outcome.tabId !== null) {
          addedTabs += 1;
          groupTabIds.push(outcome.tabId);
        }
      }

      if (groupTabIds.length === 0) {
        continue;
      }

      let groupId: number | null = null;
      try {
        groupId = await tabService.createIsland(
          groupTabIds,
          step.title,
          step.color as chrome.tabGroups.Color,
          windowId
        );
      } catch (error) {
        logger.warn('TransferService', `Could not create imported group "${step.title}":`, error);
      }

      if (groupId === null) {
        counters.failedGroups += 1;
        continue;
      }

      addedGroups += 1;

      if (step.collapsed) {
        try {
          const collapsed = await tabService.updateTabGroupCollapse(groupId, true);
          if (!collapsed) {
            counters.collapseFailures += 1;
          }
        } catch (error) {
          counters.collapseFailures += 1;
          logger.warn('TransferService', `Could not collapse imported group "${step.title}":`, error);
        }
      }
    }

    if (pendingDiscards.length > 0) {
      const discardResults = await Promise.allSettled(
        pendingDiscards.map(({ tabId }) => tabService.discardTabWhenReady(tabId))
      );
      discardResults.forEach((result, index) => {
        if (result.status === 'rejected' || !result.value) {
          counters.discardFailures += 1;
          logger.warn('TransferService', `Could not discard imported tab "${pendingDiscards[index].title}":`, result.status === 'rejected' ? result.reason : 'Tab URL did not commit in time');
        }
      });
    }

    const partial = addedTabs < plan.totalTabs || addedGroups < plan.totalGroups;
    const issues = buildIssues(counters);

    logger.info(
      'TransferService',
      `Imported ${addedTabs}/${plan.totalTabs} tabs and ${addedGroups}/${plan.totalGroups} groups into ${options.destination}.`
    );

    return {
      windowId,
      addedTabs,
      addedGroups,
      plannedTabs: plan.totalTabs,
      plannedGroups: plan.totalGroups,
      skippedUnsupportedTabs: plan.skippedUnsupportedTabs,
      skippedGroups: plan.skippedGroups,
      extractedPinnedTabs: plan.extractedPinnedTabs,
      partial,
      issues
    };
  }
};
