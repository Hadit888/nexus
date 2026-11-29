import { jsonRequest } from '../../../../api/providers.mjs';
import { standard } from '../../adapters/aerodrome/index.ts';
import { slipstream } from '../../adapters/slipstream/index.ts';
import { baseReader } from '../../adapters/base-rpc/index.ts';
import { candidate, volatility } from './validator.ts';
import type { Pool, Snapshot } from '../../models/pool.ts';
export function createScanner({fetcher=fetch,env=process.env,clock=Date.now} = {}) {
  const get = (path: string) => jsonRequest(fetcher,'https://api.geckoterminal.com/api/v2/networks/base'+path,{headers:{Accept:'application/json;version=20230203'}});
  return async function scan(): Promise<Snapshot> {
    const started = clock();
    const warnings: string[] = [], found = new Map<string,Pool>();
    let available = 0;
    for (const adapter of [standard,slipstream]) {
      try {
        const data = await get('/dexes/'+adapter.dex+'/pools?page=1');
        if (!Array.isArray(data?.data)) throw new Error('Invalid discovery response');
        available++;
        for (const item of data.data) {
          const pool = candidate(item,adapter.dex,adapter.venue);
          if (pool) found.set(pool.id,pool);
        }
      } catch { warnings.push('Discovery unavailable: '+adapter.dex); }
    }
    if (!available) throw new Error('Aerodrome discovery unavailable');
    const pools = [...found.values()].sort((a,b)=>(b.tvl??0)-(a.tvl??0)).slice(0,8);
    let reader;
    try { reader = await baseReader(fetcher,env.BASE_RPC_URL); }
    catch { warnings.push('Base RPC unavailable or incorrect network; all allocations blocked'); }
    // Two pools at a time; bounded discovery and history traffic.
    const results: Pool[] = [];
    for (let i=0;i<pools.length;i+=2) {
      results.push(...await Promise.all(pools.slice(i,i+2).map(async initial => {
        let pool = initial;
        if (reader) {
          try { pool = await reader.validate(pool); }
          catch { pool.issues.push('Contract validation failed or unsupported factory'); }
        } else pool.issues.push('No on-chain validation');
        try { pool.volatilityPct = volatility(await get('/pools/'+pool.id+'/ohlcv/day?limit=30&currency=usd&token=base'),clock()); }
        catch { pool.issues.push('Price history unavailable'); }
        return pool;
      })));
    }
    return {mode:'live',chainId:8453,fetchedAt:new Date(started).toISOString(),stale:false,pools:results,warnings,
      coverage:'Bounded scan: first GeckoTerminal page per DEX; up to 8 major-pair pools. Standard + legacy Slipstream. Not a complete chain index.'};
  };
}
