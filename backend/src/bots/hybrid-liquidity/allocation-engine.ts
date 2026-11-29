import type { Decision, Allocation } from '../../models/strategy.ts';
import type { Portfolio } from '../../models/position.ts';
export function allocate(decisions: Decision[], p: Portfolio): Allocation[] {
  const l=p.limits, result: Allocation[]=[];
  const deployed=p.positions.reduce((s,a)=>s+a.cents,0);
  let available=Math.min(p.cashCents,Math.floor(p.initialCents*l.maxDeployedPct/100)-deployed);
  let cl=p.positions.filter(p=>p.strategy==='concentrated').reduce((s,p)=>s+p.cents,0);
  const eligible=decisions.filter(d=>d.eligible && !p.positions.some(a=>a.poolId===d.pool.id));
  let weight=eligible.reduce((s,d)=>s+Math.max(1,d.rankScore),0);
  for(const d of eligible) {
    if(p.positions.length+result.length>=l.maxPositions || available<=0) break;
    const fraction=Math.max(1,d.rankScore)/weight;
    weight-=Math.max(1,d.rankScore);
    const cap=d.strategy==='concentrated'?Math.max(0,Math.floor(p.initialCents*l.maxConcentratedPct/100)-cl):available;
    const cents=Math.min(available,Math.floor(available*fraction),Math.floor(p.initialCents*l.maxPoolPct/100),cap);
    if(cents<=0 || cents*(d.net.modeledReturnPct??0)/100-p.assumptions.gasUsd*100<=0) continue;
    result.push({poolId:d.pool.id,pair:d.pool.pair,strategy:d.strategy,cents});
    available-=cents; if(d.strategy==='concentrated') cl+=cents;
  }
  return result;
}
