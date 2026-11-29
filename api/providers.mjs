import { readSnapshot, signals } from '../src/market.mjs';
import { readFile } from 'node:fs/promises';

const GECKO = 'https://api.geckoterminal.com/api/v2/networks/base';
const FACTORY = '0x420dd381b31aef6683db6b902084cb0ffecE40da'.toLowerCase();
export const registry = new Map([
  ['0xcdac0d6c6c59727a65f871236188350531885c43', 'classic'],
  ['0x27a8afa3bd49406e48a074350fb7b2020c43b2bd', 'classic'],
  ['0x6cdcb1c4a4d1c3c6d054b27ac5b77e89eafb971d', 'classic'],
  ['0xb2cc224c1c9fee385f8ad6a55b4d94e92359dc59', 'concentrated'],
  ['0xdbc6998296caa1652a810dc8d3baf4a8294330f1', 'concentrated'],
]);
const address = /^0x[a-f0-9]{40}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const word = value => BigInt(value).toString(16).padStart(64,'0');

function numeric(value, nonnegative = false) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^-?\d+(\.\d+)?(?:e[+-]?\d+)?$/i.test(value))) return null;
  const number = Number(value);
  return Number.isFinite(number) && (!nonnegative || number >= 0) ? number : null;
}

export async function jsonRequest(fetcher,url, options = {}, limit = 2_000_000) {
  const timeout = AbortSignal.timeout(8000);
  const signal = options.signal ? AbortSignal.any([options.signal,timeout]) : timeout;
  const response = await fetcher(url,{...options,signal,redirect:'error'});
  if (!response.ok) throw new Error('Dostawca HTTP ' + response.status);
  if (Number(response.headers.get('content-length')) > limit) throw new Error('Odpowiedź za duża');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Pusta odpowiedź dostawcy');
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('Odpowiedź za duża');
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function normalizeGecko(payload) {
  if (!Array.isArray(payload?.data)) throw new Error('Nieprawidłowy format danych rynku');
  const records = new Map();
  for (const item of payload.data) {
    const a = item?.attributes;
    const id = typeof a?.address === 'string' ? a.address.toLowerCase() : '';
    const classification = registry.get(id);
    const dex = item?.relationships?.dex?.data?.id;
    const expectedDex = classification === 'classic' ? 'aerodrome-base' : 'aerodrome-slipstream';
    if (!classification || (dex && dex !== expectedDex) || typeof a.name !== 'string' || !a.name.trim()) continue;
    const tvl = numeric(a.reserve_in_usd,true);
    const volume = numeric(a.volume_usd?.h24,true);
    if (tvl === null && volume === null) continue;
    const rawFee = numeric(a.pool_fee_percentage,true);
    const fee = rawFee !== null && rawFee <= 10 ? rawFee : null;
    records.set(id,{
      id,symbol:a.name.slice(0,100), classification,
      strategy:classification === 'classic' ? 'Aerodrome V1' : 'Slipstream',
      tvl,volume,total:null,base:null,rewards:null,fee,fees24h:null,feeApr:null,
      sourceLink:'https://www.geckoterminal.com/base/pools/'+id, marketSource:'GeckoTerminal', feeSource:fee === null ? null : 'GeckoTerminal · stawka raportowana', yieldSource:null, historyId:null,
    });
  }
  if (!records.size) throw new Error('Brak rekordów dla katalogu Aerodrome');
  return [...records.values()];
}

export function yieldByAddress(payload) {
  const result = new Map();
  const ambiguous = new Set();
  if (!Array.isArray(payload?.data)) throw new Error('Nieprawidłowy format danych APY');
  for (const row of payload.data) {
    const rawId = row?.pool_old ?? row?.poolAddress;
    if (typeof rawId !== 'string' || row.chain !== 'Base') continue;
    const id = rawId.toLowerCase();
    const classification = registry.get(id);
    const project = classification === 'classic' ? 'aerodrome-v1' : 'aerodrome-slipstream';
    if (!address.test(id) || !classification || row.project !== project || !uuid.test(row.pool) || ambiguous.has(id)) continue;
    if (result.has(id)) { result.delete(id); ambiguous.add(id); continue; }
    result.set(id,{total:numeric(row.apy),base:numeric(row.apyBase),rewards:numeric(row.apyReward),yieldSource:'DefiLlama',historyId:row.pool});
  }
  return result;
}

function rpcFor(fetcher, url) {
  let id = 0;
  const signal = AbortSignal.timeout(8000);
  return async (method, params = []) => {
    const requestId = ++id;
    const body = await jsonRequest(fetcher,url,{
      method:'POST',signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params}),
    },64000);
    if (body?.id !== requestId || body?.error || typeof body?.result !== 'string') throw new Error('Błąd odczytu Base RPC');
    return body.result;
  };
}

export async function poolFees(fetcher,rpcUrl,pools) {
  const rpc = rpcFor(fetcher,rpcUrl);
  if ((await rpc('eth_chainId')).toLowerCase() !== '0x2105') throw new Error('RPC zwróciło sieć inną niż Base');
  const block = await rpc('eth_blockNumber');
  if (!/^0x[0-9a-f]+$/i.test(block)) throw new Error('Brak bloku');
  const call = async (to,data) => {
    const result = await rpc('eth_call',[{to,data},block]);
    if (!/^0x[0-9a-f]{64}$/i.test(result)) throw new Error('Nieprawidłowy wynik ABI');
    return BigInt(result);
  };
  const states = await Promise.allSettled(pools.map(async pool => {
    if (pool.classification === 'concentrated') {
      const fee = await call(pool.id,'0xddca3f43');
      if (fee > 100000n) throw new Error('Stawka poza zakresem');
      return [pool.id,{fee:Number(fee)/10000,feeSource:'Base · fee()',block}];
    }
    const parameter = word(pool.id);
    const [isPool,stable] = await Promise.all([
      call(FACTORY,'0x5b16ebb7'+parameter),call(pool.id,'0x22be3de1'),
    ]);
    if (isPool !== 1n || (stable !== 0n && stable !== 1n)) throw new Error('Niepotwierdzona pula Classic');
    const fee = await call(FACTORY,'0xcc56b2c5'+parameter+word(stable));
    if (fee > 300n) throw new Error('Stawka poza zakresem');
    return [pool.id,{fee:Number(fee)/100,feeSource:'Base · PoolFactory',classification:stable === 1n ? 'stable' : 'volatile',block}];
  }));
  return new Map(states.filter(state => state.status === 'fulfilled').map(state => state.value));
}

export function parseOhlcv(payload) {
  const rows = payload?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows)) throw new Error('Nieprawidłowy format historii ceny');
  return rows.filter(Array.isArray).map(([timestamp,,, ,close,volume]) => ({
    timestamp:numeric(timestamp,true),value:numeric(close,true),volume:numeric(volume,true),
  })).filter(point => point.timestamp !== null && point.timestamp > 0 && point.timestamp < 4_102_444_800 && point.value !== null)
    .sort((a,b) => a.timestamp-b.timestamp).slice(-90);
}

export function parseYieldHistory(payload) {
  if (!Array.isArray(payload?.data)) throw new Error('Nieprawidłowy format historii APY');
  return payload.data.map(row => ({timestamp:typeof row?.timestamp === 'string' ? Date.parse(row.timestamp)/1000 : NaN,value:numeric(row?.apy)}))
    .filter(point => Number.isFinite(point.timestamp) && point.timestamp > 0 && point.timestamp < 4_102_444_800 && point.value !== null)
    .sort((a,b) => a.timestamp-b.timestamp).slice(-90);
}

const demoData = JSON.parse(await readFile(new URL('../data/demo.json',import.meta.url),'utf8'));
export const demo = {
  mode:'demo', fetchedAt:null, stale:false, warnings:[],
  pools:readSnapshot(demoData,{demo:true}).map((pool,index) => ({
    ...pool,volume:[250000,740000,null,34000][index],fee:[0.05,0.3,null,0.05][index],fees24h:null,feeApr:null,
    marketSource:'Symulacja',feeSource:'Symulacja',yieldSource:'Symulacja',
    classification:['stable','volatile','concentrated','volatile'][index],
  })),
};

function cached(load, ttl, ttlStale, clock) {
  let latest, pending;
  return async () => {
    if (latest && clock()-latest.millis < ttl) return {...latest.data,stale:false};
    if (!pending) pending = load().then(data => {
      latest = {data,millis:clock()};
      return {...data,stale:false};
    }).catch(error => {
      if (latest && clock()-latest.millis < ttlStale) return {...latest.data,stale:true};
      throw error;
    }).finally(() => { pending = null; });
    return pending;
  };
}

export function createMarket({fetcher=fetch, env=process.env, clock=Date.now} = {}) {
  const gecko = path => jsonRequest(fetcher,GECKO+path,{headers:{Accept:'application/json;version=20230203'}});
  const llamaKey = env.DEFILLAMA_API_KEY?.trim();
  const yieldURL = env.DEFILLAMA_POOLS_URL || (llamaKey ? 'https://pro-api.llama.fi/'+encodeURIComponent(llamaKey)+'/yields/poolsOld' : null);
  const yields = cached(async () => ({values:yieldURL ? yieldByAddress(await jsonRequest(fetcher,yieldURL,{},24_000_000)) : new Map()}),600000,0,clock);
  const getLive = cached(async () => {
    const market = normalizeGecko(await gecko('/pools/multi/'+[...registry.keys()].join(',')));
    const fetchedAt = new Date(clock()).toISOString();
    const [feeResult,yieldResult] = await Promise.allSettled([
      poolFees(fetcher,env.BASE_RPC_URL || 'https://mainnet.base.org',market),yields(),
    ]);
    const fees = feeResult.value ?? new Map();
    const apy = yieldResult.value?.values ?? new Map();
    const warnings = [];
    if (market.length < registry.size) warnings.push('Źródło zwróciło część obserwowanych pul.');
    if (fees.size < market.length) warnings.push('Dla części pul nie udało się potwierdzić opłaty w Base RPC.');
    if (market.some(pool => apy.get(pool.id)?.total == null)) warnings.push('APY pokazujemy tylko dla rekordów powiązanych jednoznacznym adresem.');
    const pools = market.map(pool => {
      const enriched = {...pool,...fees.get(pool.id),...apy.get(pool.id)};
      if (enriched.fee !== null && pool.volume !== null) {
        enriched.fees24h = pool.volume * enriched.fee / 100;
        if (pool.tvl > 0) {
          const feeApr = enriched.fees24h * 36500 / pool.tvl;
          enriched.feeApr = Number.isFinite(feeApr) ? feeApr : null;
        }
      }
      return enriched;
    });
    return {mode:'live',fetchedAt,warnings,pools};
  },120000,3600000,clock);
  const historyCache = new Map();
  async function history(id,metric) {
    if (!registry.has(id) || !['price','apy'].includes(metric)) throw new RangeError('Pula lub metryka poza katalogiem');
    const key = id+'/'+metric;
    if (!historyCache.has(key)) historyCache.set(key,cached(async () => {
      let points,source;
      if (metric === 'price') {
        points = parseOhlcv(await gecko('/pools/'+id+'/ohlcv/day?limit=90&currency=usd&token=base'));
        source = 'GeckoTerminal · cena tokena bazowego w USD';
      } else {
        const pool = (await getLive()).pools.find(item => item.id === id);
        if (!pool?.historyId) return {points:[],source:'Brak dopasowanego źródła APY'};
        const url = llamaKey ? 'https://pro-api.llama.fi/'+encodeURIComponent(llamaKey)+'/yields/v1/chart/'+pool.historyId : 'https://yields.llama.fi/chart/'+pool.historyId;
        points = parseYieldHistory(await jsonRequest(fetcher,url,{},6_000_000));
        source = 'DefiLlama · raportowany APY puli';
      }
      return {points,source,fetchedAt:new Date(clock()).toISOString()};
    },600000,3600000,clock));
    return historyCache.get(key)();
  }
  return {getLive,history};
}

export function poolContext(pool) {
  const relevantSignals = signals(pool).filter(item => item !== 'Niepełne dane');
  const risk = {
    volatile:'Zmiana relacji cen powoduje rozbieżność względem trzymania tokenów.',
    stable:'Odchylenie od parytetu może skutkować koncentracją w słabszym aktywie.',
    concentrated:'Poza zakresem pozycja może przestać zarabiać opłaty i skupić się na jednym tokenie.',
    classic:'Sprawdź wariant stable/volatile i model krzywej.',
    unknown:'Ustal typ puli i zasady opłat.',
  }[pool.classification];
  return {pool:pool.symbol,type:pool.strategy,tvl:pool.tvl,volume24h:pool.volume,
    apy:pool.total,baseApy:pool.base,rewardsApy:pool.rewards,swapFee:pool.fee,
    risk,signals:relevantSignals,sources:[...new Set([pool.marketSource,pool.feeSource,pool.yieldSource].filter(Boolean))]};
}
