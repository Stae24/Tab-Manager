import { Command, CommandRecord, MoveIslandParams } from './types';
import { tabService } from '../../services/tabService';

export type { MoveIslandParams } from './types';

export class MoveIslandCommand implements Command {
  constructor(
    private params: MoveIslandParams,
    public label: string = 'Move Island'
  ) {}

  toRecord(): CommandRecord {
    return {
      type: 'move-island',
      payload: { ...this.params },
    };
  }

  async execute() {
    await tabService.moveIsland(this.params.islandId, this.params.toIndex, this.params.toWindowId);
  }

  async undo() {
    await tabService.moveIsland(this.params.islandId, this.params.fromIndex, this.params.fromWindowId);
  }
}
