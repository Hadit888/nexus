import type { Pool } from '../../models/pool.ts';
import type { Assumptions } from '../../models/risk.ts';
export function netYield(pool: Pool, assumptions: Assumptions) {
  const feeApr = pool.feePct !== null && pool.volume24h !== null && pool.tvl !== null && pool.tvl > 0
    ? pool.volume24h * pool.feePct * 365 / pool.tvl : null;
  const r = assumptions.relativePriceRatio;
  const ilLossPct = pool.kind === 'volatile' ? (1-2*Math.sqrt(r)/(1+r))*100
    : pool.kind === 'stable' ? assumptions.stableLossPct : assumptions.concentratedLossPct;
  const uptime = pool.kind === 'concentrated' ? assumptions.concentratedUptime : 1;
  const modeledReturnPct = feeApr === null ? null : feeApr*assumptions.feeCapture*uptime*assumptions.days/365-ilLossPct-2*assumptions.slippageBps/100;
  return {feeApr,rewardsApr:pool.rewardsApr,modeledReturnPct,ilLossPct,
    label:'Scenario vs holding before gas; unknown rewards excluded. Pool-wide fee proxy, not a position quote.'};
}
