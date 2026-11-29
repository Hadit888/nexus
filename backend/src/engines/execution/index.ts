import { randomUUID } from 'node:crypto';
import { guard } from '../risk-guardian/index.ts';
import { simulate } from '../../bots/hybrid-liquidity/simulator.ts';
import type { Portfolio } from '../../models/position.ts';
import type { Allocation, Decision } from '../../models/strategy.ts';
import type { Snapshot } from '../../models/pool.ts';
// Only paper execution exists. No signer, wallet provider or transaction adapter.
export function executePaper(p: Portfolio, allocations: Allocation[], decisions: Decision[], snapshot: Snapshot, now: number) {
  const errors=guard(p,allocations,decisions,snapshot,now);
  if(errors.length) throw new Error(errors.join('; '));
  const positions=allocations.map(a=>({...a,id:randomUUID(),openedAt:now,snapshotAt:snapshot.fetchedAt,execution:'paper' as const,
    scenarioPnlCents:simulate(a,decisions.find(d=>d.pool.id===a.poolId)!,p.assumptions),assumptions:structuredClone(p.assumptions)}));
  // Atomic synchronous ledger commit after every check and calculation.
  p.cashCents-=allocations.reduce((s,a)=>s+a.cents,0);
  p.positions.push(...positions);
  return structuredClone(positions);
}
