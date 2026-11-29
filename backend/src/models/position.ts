import type { Limits, Assumptions } from './risk.ts';
import type { Allocation } from './strategy.ts';
export interface Position extends Allocation {
  id: string; openedAt: number; snapshotAt: string; execution: 'paper';
  scenarioPnlCents: number; assumptions: Assumptions;
}
export interface Portfolio {
  scope: 'treasury' | 'user'; mode: 'approval' | 'auto'; initialCents: number;
  cashCents: number; positions: Position[]; limits: Limits; assumptions: Assumptions;
}
