import type { Allocation, Decision } from '../../models/strategy.ts';
import type { Assumptions } from '../../models/risk.ts';
export function simulate(a: Allocation, d: Decision, assumptions: Assumptions) {
  if (d.net.modeledReturnPct===null) throw new Error('No yield model');
  return Math.round(a.cents*d.net.modeledReturnPct/100-assumptions.gasUsd*100);
}
