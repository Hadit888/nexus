import { analyze } from './analyzer.ts';
import type { Snapshot } from '../../models/pool.ts';
import type { Portfolio } from '../../models/position.ts';
import type { Decision } from '../../models/strategy.ts';
export function selectStrategies(snapshot: Snapshot, portfolio: Portfolio): Decision[] {
  return snapshot.pools.map(pool=>({...analyze(pool,portfolio.limits,portfolio.assumptions),
    strategy:pool.venue==='slipstream' ? 'concentrated' as const : 'passive' as const}))
    .sort((a,b)=>Number(b.eligible)-Number(a.eligible) || b.rankScore-a.rankScore || a.pool.id.localeCompare(b.pool.id));
}
