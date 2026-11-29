import { supportedPair, TOKENS } from '../../adapters/aerodrome/index.ts';
import type { Pool } from '../../models/pool.ts';
export const nonnegative = (value: unknown): number | null => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(\.\d+)?(?:e[+-]?\d+)?$/i.test(value))) return null;
  const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : null;
};
export function candidate(item: any, dex: string, venue: Pool['venue']): Pool | null {
  const rawId = item?.attributes?.address;
  const id = typeof rawId === 'string' ? rawId.toLowerCase() : ''; 
  if (!/^0x[a-f0-9]{40}$/.test(id ?? '') || item?.relationships?.dex?.data?.id !== dex) return null;
  const tokens = ['base_token','quote_token'].map(key => {
    const ref = item?.relationships?.[key]?.data?.id;
    return typeof ref === 'string' && /^base_0x[a-fA-F0-9]{40}$/.test(ref) ? ref.slice(5).toLowerCase() : '';
  });
  if (!supportedPair(tokens)) return null;
  return {id,pair:tokens.map(t => TOKENS[t]).join('/'),tokens,venue,kind:venue === 'slipstream' ? 'concentrated' : 'unknown',
    tvl:nonnegative(item.attributes.reserve_in_usd),volume24h:nonnegative(item.attributes.volume_usd?.h24),
    feePct:null,verified:false,block:null,issues:[],volatilityPct:null,
    volatilitySource:'Base-token USD daily closes; not pair-relative volatility',rewardsApr:null,
    source:'GeckoTerminal + Base RPC',sourceUrl:'https://www.geckoterminal.com/base/pools/'+id};
}
export function volatility(payload: any, now: number): number | null {
  const rows = payload?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows)) return null;
  const points = rows.filter(r => Array.isArray(r) && Number.isFinite(r[0]) && r[0] <= now/1000 && r[4] > 0 && Number.isFinite(r[4]))
    .sort((a,b) => a[0]-b[0]);
  if (points.length < 8 || now/1000-points.at(-1)[0] > 172800) return null;
  const returns: number[] = [];
  for (let i=1;i<points.length;i++) {
    if (points[i][0]-points[i-1][0] !== 86400) return null;
    returns.push(Math.log(points[i][4]/points[i-1][4]));
  }
  const mean = returns.reduce((a,b)=>a+b,0)/returns.length;
  return Math.sqrt(returns.reduce((s,v)=>s+(v-mean)**2,0)/(returns.length-1)*365)*100;
}
