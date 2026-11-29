import { selectStrategies } from './strategy-selector.ts';
import { fresh } from '../../engines/risk-guardian/index.ts';
import { simulate } from './simulator.ts';
import type { Portfolio } from '../../models/position.ts';
import type { Snapshot } from '../../models/pool.ts';
export function monitor(p: Portfolio,snapshot: Snapshot,now: number) {
  const decisions=selectStrategies(snapshot,p),isFresh=fresh(snapshot,p.limits,now);
  return {execution:'paper',realizedPnl:null,markToMarketPnl:null,
    label:'Scenario projection only; not accrued earnings, backtest, or LP mark-to-market',
    positions:p.positions.map(position=>{
      const d=decisions.find(d=>d.pool.id===position.poolId);
      return {...position,currentScenarioPnlCents:isFresh && d?.eligible?simulate(position,d,position.assumptions):null,
        alerts:!isFresh?['Stale market data']:!d?['Pool absent from bounded scan']:d.reasons};
    })};
}
