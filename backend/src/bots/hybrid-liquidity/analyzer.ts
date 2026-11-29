import { netYield } from '../../engines/yield-calculator/index.ts';
import type { Pool } from '../../models/pool.ts';
import type { Limits, Assumptions } from '../../models/risk.ts';
export function analyze(pool: Pool, limits: Limits, assumptions: Assumptions) {
  const reasons = [...pool.issues];
  if (!pool.verified) reasons.push('No supported contract validation');
  if (pool.tvl===null || pool.tvl<limits.minTvl) reasons.push('TVL below limit or missing');
  if (pool.volume24h===null || pool.volume24h<limits.minVolume24h) reasons.push('Volume below limit or missing');
  if (pool.feePct===null) reasons.push('Fee unavailable');
  if (pool.volatilityPct===null) reasons.push('Insufficient recent price history');
  const riskScore = Math.min(100,Math.round(10+(pool.venue==='slipstream'?20:5)
    +(pool.tvl===null || pool.tvl<100000?30:pool.tvl<1000000?15:0)
    +(pool.volume24h===null || pool.volume24h<10000?15:0)
    +(pool.volatilityPct===null?25:Math.min(25,pool.volatilityPct/5))
    +(pool.rewardsApr===null?5:0)+(!pool.verified?40:0)));
  if (riskScore>limits.maxRiskScore) reasons.push('Heuristic risk score above limit');
  const net=netYield(pool,assumptions);
  if (net.modeledReturnPct===null || net.modeledReturnPct<=0) reasons.push('No positive modeled return before gas');
  // No APR-only ranking. Yield component is bounded at 10 points.
  const rankScore=Math.round((100-riskScore)*0.5+Math.min(20,Math.log10(1+(pool.tvl??0))*3)
    +Math.min(20,Math.log10(1+(pool.volume24h??0))*3)+Math.min(10,Math.max(0,net.modeledReturnPct??0)));
  return {pool,riskScore,rankScore,reasons,eligible:reasons.length===0,net};
}
