import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {createScanner} from '../backend/src/bots/hybrid-liquidity/scanner.ts';
import {candidate,volatility} from '../backend/src/bots/hybrid-liquidity/validator.ts';
import {createMarketData} from '../backend/src/engines/market-data/index.ts';
import {createPositionManager} from '../backend/src/engines/position-manager/index.ts';
import {config,guard} from '../backend/src/engines/risk-guardian/index.ts';
import {netYield} from '../backend/src/engines/yield-calculator/index.ts';
import {selectStrategies} from '../backend/src/bots/hybrid-liquidity/strategy-selector.ts';
import {allocate} from '../backend/src/bots/hybrid-liquidity/allocation-engine.ts';
import {STANDARD_FACTORY,TOKENS} from '../backend/src/adapters/aerodrome/index.ts';
import {SLIPSTREAM_FACTORIES} from '../backend/src/adapters/slipstream/index.ts';
import {createApp} from '../api/app.mjs';
const now=Date.UTC(2026,10,22);
const [weth,usdc,btc,usdbc]=Object.keys(TOKENS);
const ids=['0x'+'1'.repeat(40),'0x'+'2'.repeat(40),'0x'+'3'.repeat(40)];
const pairTokens=[[weth,usdc],[btc,weth],[usdc,usdbc]];
const word=n=>'0x'+BigInt(n).toString(16).padStart(64,'0');
const series={data:{attributes:{ohlcv_list:Array.from({length:10},(_,i)=>[now/1000-(9-i)*86400,1,1,1,100+i%2,100])}}};
function item(i,venue=i===1?'slipstream':'standard') {
  return {attributes:{address:ids[i],name:'UNTRUSTED NAME',reserve_in_usd:'1000000',volume_usd:{h24:'5000000'}},
    relationships:{dex:{data:{id:venue==='slipstream'?'aerodrome-slipstream':'aerodrome-base'}},base_token:{data:{id:'base_'+pairTokens[i][0]}},quote_token:{data:{id:'base_'+pairTokens[i][1]}}}};
}
function provider({wrongChain=false,spoof=false,offline=false,partial=false}={}) {
  const calls=[];
  const fetcher=async(url,options={})=>{
    if(offline)throw Error('Offline');
    if(url.includes('/dexes/')) {
      if(partial&&url.includes('slipstream'))throw Error('Partial');
      return Response.json({data:url.includes('slipstream')?[item(1)]:[item(0),item(2)]});
    }
    if(url.includes('/ohlcv/'))return Response.json(series);
    assert.equal(url,'https://mainnet.base.org');
    const req=JSON.parse(options.body);calls.push(req);
    assert.ok(['eth_call','eth_chainId','eth_blockNumber'].includes(req.method));
    let result;
    if(req.method==='eth_chainId')result=wrongChain?'0x1':'0x2105';
    else if(req.method==='eth_blockNumber')result='0x123';
    else {
      assert.equal(req.params[1],'0x123');
      const {to,data}=req.params[0],sel=data.slice(0,10),i=ids.indexOf(to);
      if(sel==='0xc45a0155')result=word(i===1?SLIPSTREAM_FACTORIES[0]:STANDARD_FACTORY);
      else if(sel==='0x0dfe1681')result=word(pairTokens[i][0]);
      else if(sel==='0xd21220a7')result=word(pairTokens[i][1]);
      else if(sel==='0x5b16ebb7')result=word(1);
      else if(sel==='0x22be3de1')result=word(i===2?1:0);
      else if(sel==='0xcc56b2c5')result=word(30);
      else if(sel==='0xddca3f43')result=word(3000);
      else if(sel==='0xd0c93a7c')result=word(100);
      else if(sel==='0x1698ee82') {
        assert.equal(data.slice(-64),word(100).slice(2));
        result=word(spoof?ids[0]:ids[1]);
      } else throw Error('Unexpected selector '+sel);
    }
    return Response.json({jsonrpc:'2.0',id:req.id,result});
  };
  return {fetcher,calls};
}
const scanWith=opts=>createScanner({...provider(opts),clock:()=>now,env:{}})();
const portfolio=(options={})=>({scope:'user',mode:'approval',initialCents:1000000,cashCents:1000000,positions:[],...config(),...options});

test('HLB scans standard volatile/stable and Slipstream, validates address identities and pins read-only RPC',async()=>{
  const p=provider(),s=await createScanner({...p,clock:()=>now,env:{}})();
  assert.equal(s.mode,'live');assert.equal(s.chainId,8453);assert.equal(s.pools.length,3);
  assert.deepEqual(s.pools.map(p=>p.kind).sort(),['concentrated','stable','volatile']);
  assert.ok(s.pools.every(p=>p.verified&&p.block==='0x123'&&p.volatilityPct!==null));
  assert.equal(s.pools[0].pair,'WETH/USDC');assert.equal(s.pools[0].rewardsApr,null);
  assert.match(s.coverage,/Not a complete/);assert.ok(p.calls.length>10);
});

test('HLB rejects fake tokens, wrong DEX and wrong-chain sources, and fails closed on factory mismatch',async()=>{
  const bad=item(0);bad.relationships.base_token.data.id='base_0x'+'f'.repeat(40);
  assert.equal(candidate(bad,'aerodrome-base','standard'),null);
  assert.equal(candidate(item(0),'aerodrome-slipstream','slipstream'),null);
  const wrong=await scanWith({wrongChain:true});assert.ok(wrong.pools.every(p=>!p.verified));
  const spoof=await scanWith({spoof:true});assert.equal(spoof.pools.find(p=>p.venue==='slipstream').verified,false);
  assert.ok(selectStrategies(wrong,portfolio()).every(d=>!d.eligible));
});

test('HLB provider outage is not replaced with demo; partial discovery is disclosed',async()=>{
  await assert.rejects(scanWith({offline:true}),/discovery unavailable/);
  const partial=await scanWith({partial:true});assert.equal(partial.pools.length,2);assert.match(partial.warnings[0],/Discovery unavailable/);
});

test('HLB volatility requires recent consecutive daily closes, not duplicates or gaps',()=>{
  assert.ok(volatility(series,now)>0);
  assert.equal(volatility(series,now+3*86400000),null);
  const dup=structuredClone(series);dup.data.attributes.ohlcv_list[2][0]=dup.data.attributes.ohlcv_list[1][0];
  assert.equal(volatility(dup,now),null);
  assert.equal(volatility({data:{attributes:{ohlcv_list:[]}}},now),null);
});

test('HLB cache coalesces refresh and isolates returned objects; stale age blocks allocation',async()=>{
  let time=now,count=0,fail=false;
  const s=await scanWith();const market=createMarketData({clock:()=>time,scan:async()=>{count++;if(fail)throw Error('Offline');return structuredClone(s);}});
  await Promise.all([market.snapshot(),market.snapshot()]);assert.equal(count,1);
  const one=await market.snapshot();one.pools.length=0;assert.equal((await market.snapshot()).pools.length,3);
  time+=180000;fail=true;const stale=await market.snapshot();assert.equal(stale.stale,true);
  assert.match(guard(portfolio(),[],[],stale,time)[0],/stale/);
  time+=3600000;await assert.rejects(market.snapshot());
});

test('HLB rejects invalid limits, cross-group config keys, NaN and excessive costs',()=>{
  for(const input of [{limits:{maxPoolPct:NaN}},{limits:{maxPositions:2.5}},{assumptions:{maxAgeSeconds:2}},{limits:{maxGasUsd:1}},{assumptions:{feeCapture:2}},{limits:null}])assert.throws(()=>config(input));
});

test('HLB net scenario uses correct units, distinguishes unknown rewards, and does not reuse volatile IL for CL',async()=>{
  const s=await scanWith(),a=config().assumptions,p=s.pools.find(p=>p.kind==='volatile');
  const net=netYield(p,a);
  assert.equal(net.feeApr,547.5);
  const expected=547.5*.5*30/365-(1-2*Math.sqrt(1.1)/2.1)*100-.6;
  assert.ok(Math.abs(net.modeledReturnPct-expected)<1e-10);assert.equal(net.rewardsApr,null);
  assert.equal(netYield(s.pools.find(p=>p.kind==='concentrated'),a).ilLossPct,5);
  assert.equal(netYield({...p,feePct:null},a).modeledReturnPct,null);
});

test('HLB ranking is not APR-only and allocation respects portfolio-wide caps in cents',async()=>{
  const s=await scanWith(),p=portfolio(),d=selectStrategies(s,p);
  assert.equal(d.length,3);assert.ok(d.every(d=>d.eligible));
  const allocations=allocate(d,p);
  assert.ok(allocations.some(a=>a.strategy==='concentrated'));assert.ok(allocations.some(a=>a.strategy==='passive'));
  assert.deepEqual(guard(p,allocations,d,s,now),[]);
  assert.ok(allocations.every(a=>Number.isInteger(a.cents)&&a.cents<=300000));
  assert.ok(allocations.reduce((sum,a)=>sum+a.cents,0)<=800000);
  const unsafe={...s,pools:[{...s.pools[0],id:'0x'+'f'.repeat(40),tvl:1,volume24h:1e9},s.pools[0]]};
  assert.equal(selectStrategies(unsafe,p)[0].pool.id,s.pools[0].id);
});

test('HLB Approval needs explicit single-use approval; portfolio scopes stay isolated',async()=>{
  const s=await scanWith(),manager=createPositionManager({snapshot:async()=>structuredClone(s)},()=>now);
  const one=manager.create({scope:'treasury',mode:'approval',budgetCents:1000000});
  const two=manager.create({scope:'user',mode:'approval',budgetCents:1000000});
  const plan=await manager.evaluate(one.token);assert.equal(plan.portfolio.positions.length,0);
  await assert.rejects(manager.approve(two.token,plan.proposal.id));
  const done=await manager.approve(one.token,plan.proposal.id);assert.equal(done.positions.length,3);
  assert.equal(done.portfolio.cashCents+done.portfolio.positions.reduce((s,p)=>s+p.cents,0),done.portfolio.initialCents);
  await assert.rejects(manager.approve(one.token,plan.proposal.id));
  assert.equal((await manager.monitor(two.token)).portfolio.positions.length,0);
  await assert.rejects(manager.monitor('forged-token'));
});

test('HLB Auto commits paper allocations only once and monitor labels projections',async()=>{
  const s=await scanWith(),manager=createPositionManager({snapshot:async()=>structuredClone(s)},()=>now);
  const {token}=manager.create({scope:'user',mode:'auto',budgetCents:1000000});
  const first=await manager.evaluate(token);assert.equal(first.proposal.status,'executed');
  assert.ok(first.portfolio.positions.every(p=>p.execution==='paper'));
  const next=await manager.evaluate(token);assert.equal(next.proposal.allocations.length,0);assert.equal(next.portfolio.positions.length,3);
  const monitored=await manager.monitor(token);assert.equal(monitored.monitor.markToMarketPnl,null);assert.equal(monitored.monitor.realizedPnl,null);
});

test('HLB revalidates current market before approval and blocks expiry and concurrent replay',async()=>{
  const s=await scanWith();let current=s,time=now;
  const manager=createPositionManager({snapshot:async()=>structuredClone(current)},()=>time);
  const {token}=manager.create({scope:'user',mode:'approval',budgetCents:1000000});
  let plan=await manager.evaluate(token);
  current={...s,stale:true};await assert.rejects(manager.approve(token,plan.proposal.id),/stale/);
  current=s;time+=121000;await assert.rejects(manager.approve(token,plan.proposal.id),/expired/);
  time=now;plan=await manager.evaluate(token);
  const results=await Promise.allSettled([manager.approve(token,plan.proposal.id),manager.approve(token,plan.proposal.id)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  time+=86400001;await assert.rejects(manager.monitor(token),/expired/);
});

test('HLB guard rejects aggregate same-pool overflow, negative cents and concentrated exposure',async()=>{
  const s=await scanWith(),p=portfolio(),d=selectStrategies(s,p),a=allocate(d,p);
  assert.ok(guard(p,[{...a[0],cents:-1}],d,s,now).includes('Invalid allocation'));
  assert.ok(guard(p,[{...a[0],cents:200000},{...a[0],cents:200000}],d,s,now).includes('Per-pool exposure limit'));
  const cl=a.find(a=>a.strategy==='concentrated');
  assert.ok(guard(p,[{...cl,cents:400000}],d,s,now).includes('Concentrated exposure limit'));
});

test('HLB API integrates with existing app, rejects foreign origins and supports paper workflow',async()=>{
  const app=createApp({...provider(),clock:()=>now,env:{}});
  const headers={'content-type':'application/json',host:'localhost:4174',origin:'http://localhost:4174'};
  const input={scope:'user',mode:'approval',budgetCents:1000000};
  assert.equal((await app({method:'POST',path:'/api/hlb/portfolio',headers:{...headers,origin:'https://other.example'},body:JSON.stringify(input)})).status,403);
  const created=await (await app({method:'POST',path:'/api/hlb/portfolio',headers,body:JSON.stringify(input)})).json();
  assert.match(created.token,/^[a-f0-9]{64}$/);
  const h={...headers,authorization:'Bearer '+created.token};
  const plan=await (await app({method:'POST',path:'/api/hlb/evaluate',headers:h,body:'{}'})).json();
  assert.equal(plan.decisions.length,3);assert.equal(plan.portfolio.positions.length,0);
  const done=await (await app({method:'POST',path:'/api/hlb/approve',headers:h,body:JSON.stringify({proposalId:plan.proposal.id})})).json();
  assert.equal(done.positions.length,3);
  assert.match(await (await app({path:'/hlb.mjs'})).text(),/PAPER|papierow/);
  assert.equal((await app({path:'/health'})).status,200);
});


test('HLB dashboard supports creation, ranking, Approval and independent Treasury/user controls in a simulated DOM',async()=>{
  const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
  const script=await readFile(new URL('../web/hlb.mjs',import.meta.url),'utf8');
  const node=()=>({children:[],listeners:new Map(),value:'',textContent:'',disabled:false,dataset:{},
    addEventListener(type,fn){this.listeners.set(type,fn);},appendChild(n){this.children.push(n);},
    replaceChildren(){this.children=[];this.textContent='';},querySelectorAll(){return [];}});
  const nodes=new Map([...html.matchAll(/id="(hlb-[^"]+)"/g)].map(([,id])=>[id,node()]));
  nodes.get('hlb-scope').value='treasury';nodes.get('hlb-mode').value='approval';nodes.get('hlb-budget').value='10000';
  const app=createApp({...provider(),clock:()=>now,env:{}});
  runInNewContext(script,{document:{getElementById:id=>nodes.get(id),createElement:node},Intl,
    fetch:(path,opts)=>app({path,method:opts.method,headers:Object.fromEntries(Object.entries(opts.headers).map(([key,value])=>[key.toLowerCase(),value])),body:opts.body??''})});
  const click=async id=>{await nodes.get('hlb-'+id).listeners.get('click')();await new Promise(r=>setImmediate(r));};
  const submit=async()=>{nodes.get('hlb-form').listeners.get('submit')({preventDefault(){}});await new Promise(r=>setImmediate(r));};
  await submit();assert.equal(nodes.get('hlb-evaluate').disabled,false);
  await click('evaluate');assert.equal(nodes.get('hlb-rankings').children.length,3);assert.equal(nodes.get('hlb-approve').disabled,false);
  await click('approve');assert.match(nodes.get('hlb-status').textContent,/papierowym rejestrze/);assert.equal(nodes.get('hlb-approve').disabled,true);
  nodes.get('hlb-scope').value='user';nodes.get('hlb-scope').listeners.get('change')();assert.equal(nodes.get('hlb-evaluate').disabled,true);
  await submit();assert.match(nodes.get('hlb-balance').textContent,/0 pozycji/);
  nodes.get('hlb-scope').value='treasury';nodes.get('hlb-scope').listeners.get('change')();assert.match(nodes.get('hlb-balance').textContent,/3 pozycji/);
  await click('monitor');assert.match(nodes.get('hlb-status').textContent,/Scenario projection/);
});
