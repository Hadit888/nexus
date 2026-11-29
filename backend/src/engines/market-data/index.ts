import { createScanner } from '../../bots/hybrid-liquidity/scanner.ts';
import type { Snapshot } from '../../models/pool.ts';
export function createMarketData(options: any = {}) {
  const clock = options.clock ?? Date.now, scan = options.scan ?? createScanner(options);
  let latest: Snapshot | undefined, pending: Promise<Snapshot> | undefined;
  return { async snapshot(): Promise<Snapshot> {
    if (latest && clock()-Date.parse(latest.fetchedAt) < 120000) return structuredClone(latest);
    if (!pending) pending = scan().then(result => {
      latest = result; return result;
    }).catch(error => {
      if (latest && clock()-Date.parse(latest.fetchedAt) < 3600000) return {...latest,stale:true};
      throw error;
    }).finally(()=>{ pending=undefined; });
    return structuredClone(await pending);
  }};
}
