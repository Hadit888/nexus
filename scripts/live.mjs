import { createApp } from '../api/app.mjs';

const app = createApp();
const query = async path => {
  const res = await app({path});
  if (!res.ok) throw new Error(path + ' → HTTP ' + res.status + ' · ' + (await res.json()).error);
  return res.json();
};
try {
  const live = await query('/api/pools?mode=live');
  if (live.mode !== 'live' || live.stale || !live.pools.length) throw new Error('Brak świeżego odczytu rynku.');
  console.log('Rynek GeckoTerminal:',live.pools.length,'pul, pobrano',live.fetchedAt);
  const feeCount = live.pools.filter(pool => pool.feeSource?.startsWith('Base ·')).length;
  const apyPool = live.pools.find(pool => pool.total !== null);
  console.log('Base RPC: '+feeCount+' odczytów opłaty');
  console.log('DefiLlama APY: '+(apyPool ? 'dopasowano źródło' : 'brak dopasowanego APY'));
  const [price,apy] = await Promise.allSettled([
    query('/api/history?metric=price&id='+live.pools[0].id),
    apyPool ? query('/api/history?metric=apy&id='+apyPool.id) : Promise.resolve({points:[]}),
  ]);
  for (const [name,result] of [['OHLCV',price],['Historia APY',apy]]) {
    console.log(name+': '+(result.status === 'fulfilled' ? result.value.points.length + ' punktów' : result.reason.message));
  }
  if (!feeCount || price.status !== 'fulfilled' || !price.value.points.length
    || (process.env.DEFILLAMA_API_KEY && (!apyPool || apy.status !== 'fulfilled' || !apy.value.points.length))) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
