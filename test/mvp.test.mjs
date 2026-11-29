import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../api/app.mjs';
import { createMarket, normalizeGecko, registry, yieldByAddress } from '../api/providers.mjs';
import { impermanentLoss } from '../src/scenario.mjs';
import { readWallet } from '../web/wallet.mjs';

const [classic,,,cl] = registry.keys();
const id = '0361666a-042a-4259-8e56-34774bbe40bc';
const yieldRow = {pool_old:classic,chain:'Base',project:'aerodrome-v1',pool:id,apy:9,apyBase:3,apyReward:6};
const encodeWord = n => '0x'+n.toString(16).padStart(64,'0');
function fixture({offline=false, wrongChain=false} = {}) {
  let calls = [];
  const fetcher = async (url,options) => {
    calls.push(url);
    const json = value => Response.json(value);
    if (url === 'https://mainnet.base.org') {
      const request = JSON.parse(options.body);
      const {method,params,id:requestId} = request;
      const selector = params[0]?.data.slice(0,10);
      assert.ok(['eth_chainId','eth_blockNumber','eth_call'].includes(method));
      if (method === 'eth_call') assert.equal(params[1],'0x12345');
      const result = {
        '0x5b16ebb7':encodeWord(1),'0x22be3de1':encodeWord(0),
        '0xcc56b2c5':encodeWord(30),'0xddca3f43':encodeWord(500),
      }[selector];
      return json({id:requestId,result:method === 'eth_chainId' ? (wrongChain ? '0x1' : '0x2105') : method === 'eth_blockNumber' ? '0x12345' : result});
    }
    if (url.includes('/pools/multi/')) {
      if (offline) throw new Error('No network');
      return json({data:[
        {attributes:{address:classic,name:'WETH / USDC',reserve_in_usd:'1000000',volume_usd:{h24:'200000'}}},
        {attributes:{address:cl,name:'WETH / USDC CL',reserve_in_usd:'2000000',volume_usd:{h24:'900000'}}},
        {attributes:{address:'0x'+'f'.repeat(40),name:'Obca pula',reserve_in_usd:'10000000'}},
      ]});
    }
    if (url.includes('/ohlcv/')) return json({data:{attributes:{ohlcv_list:[[1770000000,1,3,1,2,20],[1760000000,1,3,1,1.5,10]]}}});
    if (url.endsWith('/chart/'+id)) return json({data:[{timestamp:'2026-01-01T00:00:00Z',apy:9}]});
    if (url.endsWith('/pools')) return json({data:[yieldRow,{...yieldRow,pool_old:undefined,symbol:'WETH-USDC-CL',apy:300}]});
    if (url === 'https://api.openai.com/v1/responses') {
      assert.equal(options.headers.Authorization,'Bearer test-key');
      const body = JSON.parse(options.body);
      assert.equal(body.store,false);
      const context = JSON.parse(body.input);
      assert.equal(context.mode,'demo');
      assert.equal(context.userAddress,undefined);
      return json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'Sprawdź, jak zmieniają się nagrody.'}]}]});
    }
    throw new Error('Unexpected provider route');
  };
  return {fetcher,calls};
}

test('market joins by address, filters catalog, pins block and preserves distinct fee and APY units', async () => {
  const {fetcher,calls} = fixture();
  const market = createMarket({fetcher,env:{DEFILLAMA_POOLS_URL:'https://yields.llama.fi/pools'}});
  const live = await market.getLive();
  assert.equal(live.pools.length,2);
  const p = live.pools[0];
  assert.equal(p.classification,'volatile');
  assert.equal(p.fee,.3);
  assert.equal(p.fees24h,600);
  assert.equal(p.feeApr,21.9);
  assert.equal(p.total,9);
  assert.equal(live.pools[1].fee,.05);
  assert.equal(live.pools[1].total,null);
  const before = calls.length;
  await market.getLive();
  assert.equal(calls.length,before);
  assert.deepEqual((await market.history(classic,'price')).points.map(p=>p.value),[1.5,2]);
  assert.equal((await market.history(classic,'apy')).points[0].value,9);
});

test('address conflicts, wrong network and missing sources produce unknown fields', async () => {
  assert.equal(yieldByAddress({data:[yieldRow,yieldRow]}).size,0);
  const {fetcher} = fixture({wrongChain:true});
  const live = await createMarket({fetcher,env:{}}).getLive();
  assert.equal(live.pools[0].fee,null);
  assert.equal(live.pools[0].classification,'classic');
});

test('cached market snapshot remains live and stale after a refresh failure until expiry', async () => {
  const good = fixture(), bad = fixture({offline:true});
  let now = 0, offline = false;
  const market = createMarket({fetcher:(...args)=>(offline ? bad : good).fetcher(...args),env:{},clock:()=>now});
  const initial = await market.getLive();
  offline = true;
  now = 180000;
  const later = await market.getLive();
  assert.equal(later.mode,'live');
  assert.equal(later.stale,true);
  assert.equal(later.fetchedAt,initial.fetchedAt);
  now = 3700000;
  await assert.rejects(market.getLive());
});

test('API serves assets and keeps demo explicit on source failure', async () => {
  const app = createApp({fetcher:fixture({offline:true}).fetcher,env:{}});
  assert.match(await (await app({path:'/'})).text(),/<title>AlvaroFi · Liquidity Intelligence<\/title>/);
  assert.equal((await app({path:'/scenario.mjs'})).status,200);
  assert.equal((await app({path:'/api/pools?mode=live'})).status,503);
  const demo = await (await app({path:'/api/pools?mode=demo'})).json();
  assert.equal(demo.mode,'demo');
  assert.ok(demo.pools.every(pool=>pool.id.startsWith('demo-')));
  assert.equal((await app({path:'/api/history?id=demo-1'})).status,400);
});

test('analyst is labeled by response origin and uses catalog-only server context', async () => {
  const {fetcher} = fixture();
  const request = {method:'POST',path:'/api/analyst',headers:{'content-type':'application/json'},body:'{"mode":"demo","id":"demo-1"}'};
  assert.equal((await (await createApp({fetcher,env:{}})(request)).json()).kind,'rules');
  const cloud = createApp({fetcher,env:{OPENAI_API_KEY:'test-key'}});
  assert.equal((await (await cloud(request)).json()).kind,'openai');
  assert.equal((await cloud({...request,headers:{...request.headers,origin:'https://other.example'}})).status,403);
});

test('wallet requests addresses and balance only on Base and exact IL model is limited to volatile', async () => {
  const calls = [];
  const provider = {request:async ({method}) => {
    calls.push(method);
    return {eth_requestAccounts:[classic],eth_chainId:'0x2105',eth_getBalance:'0xde0b6b3a7640000'}[method];
  }};
  assert.equal((await readWallet(provider,true)).eth,'1.000000');
  assert.deepEqual(calls,['eth_requestAccounts','eth_chainId','eth_getBalance']);
  const foreign = {request:async ({method}) => {
    assert.notEqual(method,'eth_getBalance');
    return method === 'eth_chainId' ? '0x1' : [classic];
  }};
  assert.equal((await readWallet(foreign)).isBase,false);
  assert.equal(impermanentLoss('volatile',1),0);
  assert.ok(Math.abs(impermanentLoss('volatile',2)-(-5.71909584)) < .00001);
  assert.equal(impermanentLoss('concentrated',2),null);
});

test('normalizes the public GeckoTerminal v2 market response and retains provider fee provenance', () => {
  const records = normalizeGecko({data:[{
    id:'base_'+cl,type:'pool',
    attributes:{address:cl,name:'WETH / USDC 0.05%',pool_name:'WETH / USDC',
      reserve_in_usd:'2157116.1938',volume_usd:{h24:'4507724.46344965'},pool_fee_percentage:'0.05'},
    relationships:{dex:{data:{id:'aerodrome-slipstream',type:'dex'}}},
  }]});
  assert.equal(records[0].tvl,2157116.1938);
  assert.equal(records[0].volume,4507724.46344965);
  assert.equal(records[0].fee,.05);
  assert.match(records[0].feeSource,/GeckoTerminal/);
});
