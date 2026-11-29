import { createMarketData } from '../engines/market-data/index.ts';
try {
  const snapshot=await createMarketData().snapshot();
  console.log(JSON.stringify(snapshot,null,2));
  if(snapshot.stale || !snapshot.pools.some(p=>p.verified && p.venue==='standard') || !snapshot.pools.some(p=>p.verified && p.venue==='slipstream')) process.exitCode=1;
} catch(error) { console.error(error.message);process.exitCode=1; }
