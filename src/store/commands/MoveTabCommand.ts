import { Command, CommandRecord, MoveTabParams } from './types';
import { tabService } from '../../services/tabService';
import { logger } from '../../utils/logger';

export type { MoveTabParams } from './types';

export class MoveTabCommand implements Command {
  constructor(
    private params: MoveTabParams,
    public label: string = 'Move Tab'
  ) { }

  toRecord(): CommandRecord {
    return {
      type: 'move-tab',
      payload: { ...this.params },
    };
  }

  async execute() {
    await tabService.moveTab(this.params.tabId, this.params.toIndex, this.params.toWindowId);
    if (this.params.toGroupId !== -1) {
      await tabService.groupTab(this.params.tabId, this.params.toGroupId);
    } else {
      try {
        await tabService.ungroupTab(this.params.tabId);
      } catch (e) {
        logger.warn('[MoveTabCommand] Failed to ungroup tab:', e);
      }
    }
  }

  async undo() {
    await tabService.moveTab(this.params.tabId, this.params.fromIndex, this.params.fromWindowId);
    if (this.params.fromGroupId !== -1) {
      await tabService.groupTab(this.params.tabId, this.params.fromGroupId);
    } else {
      try {
        await tabService.ungroupTab(this.params.tabId);
      } catch (e) {
        logger.warn('[MoveTabCommand] Failed to ungroup tab in undo:', e);
      }
    }
  }
}
