import type { Limits, Assumptions } from '../../models/risk.ts';
import type { Snapshot } from '../../models/pool.ts';
import type { Decision, Allocation } from '../../models/strategy.ts';
import type { Portfolio } from '../../models/position.ts';
export const defaultLimits: Limits = {minTvl:100000,minVolume24h:10000,maxRiskScore:65,maxPoolPct:30,maxConcentratedPct:30,maxDeployedPct:80,maxPositions:4,maxAgeSeconds:300,maxSlippageBps:100,maxGasUsd:20};
export const defaultAssumptions: Assumptions = {days:30,feeCapture:0.5,gasUsd:2,slippageBps:30,relativePriceRatio:1.1,stableLossPct:1,concentratedLossPct:5,concentratedUptime:0.5};
export function config(input: any = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid configuration');
  for (const [key,defaults] of [['limits',defaultLimits],['assumptions',defaultAssumptions]] as const) {
    if (input[key] !== undefined && (!input[key] || typeof input[key] !== 'object' || Array.isArray(input[key]) || Object.keys(input[key]).some(k=>!Object.hasOwn(defaults,k)))) throw new Error('Invalid '+key);
  }
  const limits = {...defaultLimits,...input.limits}, assumptions = {...defaultAssumptions,...input.assumptions};
  const ranges = {minTvl:[0,1e12],minVolume24h:[0,1e12],maxRiskScore:[0,100],maxPoolPct:[1,100],maxConcentratedPct:[0,100],maxDeployedPct:[0,100],maxPositions:[1,8],maxAgeSeconds:[1,300],maxSlippageBps:[0,1000],maxGasUsd:[0,1000],days:[1,365],feeCapture:[0,1],gasUsd:[0,1000],slippageBps:[0,1000],relativePriceRatio:[0.01,100],stableLossPct:[0,100],concentratedLossPct:[0,100],concentratedUptime:[0,1]};
  for (const [key,value] of Object.entries({...limits,...assumptions})) {
    const range = ranges[key];
    if (!range || typeof value !== 'number' || !Number.isFinite(value) || value<range[0] || value>range[1]) throw new Error('Invalid configuration: '+key);
  }
  if (!Number.isInteger(limits.maxPositions)) throw new Error('Invalid position limit');
  if (assumptions.slippageBps>limits.maxSlippageBps || assumptions.gasUsd>limits.maxGasUsd) throw new Error('Scenario costs exceed limits');
  return {limits,assumptions};
}
export function fresh(snapshot: Snapshot, limits: Limits, now: number) {
  const age = now-Date.parse(snapshot.fetchedAt);
  return snapshot.mode==='live' && snapshot.chainId===8453 && !snapshot.stale && Number.isFinite(age) && age>=0 && age<=limits.maxAgeSeconds*1000;
}
export function guard(portfolio: Portfolio, allocations: Allocation[], decisions: Decision[], snapshot: Snapshot, now: number) {
  const errors: string[] = [], l=portfolio.limits;
  if (!fresh(snapshot,l,now)) errors.push('Market data stale or invalid');
  const all = [...portfolio.positions,...allocations];
  if (all.length>l.maxPositions) errors.push('Position count limit');
  let total=0,cl=0;
  const pools = new Map<string,number>();
  for (const a of all) {
    if (!Number.isSafeInteger(a.cents) || a.cents<=0) errors.push('Invalid allocation');
    total+=a.cents; if(a.strategy==='concentrated') cl+=a.cents;
    pools.set(a.poolId,(pools.get(a.poolId)??0)+a.cents);
  }
  if (total>Math.floor(portfolio.initialCents*l.maxDeployedPct/100)) errors.push('Deployment limit');
  if (cl>Math.floor(portfolio.initialCents*l.maxConcentratedPct/100)) errors.push('Concentrated exposure limit');
  if ([...pools.values()].some(v=>v>Math.floor(portfolio.initialCents*l.maxPoolPct/100))) errors.push('Per-pool exposure limit');
  if (allocations.reduce((s,a)=>s+a.cents,0)>portfolio.cashCents) errors.push('Insufficient paper cash');
  for (const a of allocations) {
    const d=decisions.find(d=>d.pool.id===a.poolId);
    if (!d?.eligible || d.strategy!==a.strategy) errors.push('Pool is no longer eligible: '+a.poolId);
    else if (d.net.modeledReturnPct===null || a.cents*d.net.modeledReturnPct/100-portfolio.assumptions.gasUsd*100<=0) errors.push('Nonpositive net scenario after gas');
  }
  return [...new Set(errors)];
}
