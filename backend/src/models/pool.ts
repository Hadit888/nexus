export type PoolKind = 'stable' | 'volatile' | 'concentrated' | 'unknown';
export interface Pool {
  id: string; pair: string; tokens: string[]; venue: 'standard' | 'slipstream';
  kind: PoolKind; tvl: number | null; volume24h: number | null; feePct: number | null;
  verified: boolean; block: string | null; issues: string[];
  volatilityPct: number | null; volatilitySource: string; rewardsApr: number | null;
  source: string; sourceUrl: string;
}
export interface Snapshot {
  mode: 'live'; chainId: 8453; fetchedAt: string; stale: boolean;
  pools: Pool[]; warnings: string[]; coverage: string;
}
