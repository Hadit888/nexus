import type { Pool } from './pool.ts';
export interface Decision {
  pool: Pool; strategy: 'passive' | 'concentrated'; riskScore: number;
  rankScore: number; reasons: string[]; eligible: boolean;
  net: { feeApr: number | null; rewardsApr: number | null; modeledReturnPct: number | null; ilLossPct: number; label: string };
}
export interface Allocation { poolId: string; pair: string; strategy: 'passive' | 'concentrated'; cents: number; }
