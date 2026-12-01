import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes, scryptSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

test('Sesja, decyzja netto, historia i wylogowanie', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'alvarofi-test-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const password = randomBytes(18).toString('hex');
  const salt = randomBytes(16);
  const email = 'qa@example.test';
  Object.assign(process.env, {DEMO_EMAIL: email, DEMO_PASSWORD_HASH:
    salt.toString('hex') + ':' + scryptSync(password, salt, 64).toString('hex'),
    SESSION_SECRET: randomBytes(32).toString('hex'), NODE_ENV: 'production', DATA_DIR: dir});
  const {handleRequest} = await import('../demo/server.mjs');
  async function request(method, url, fields = {}, cookie = '', handler = handleRequest) {
    const req = Readable.from([Buffer.from(new URLSearchParams(fields).toString())]);
    Object.assign(req, {method, url, headers: {host: 'example.test', cookie,
      origin: 'https://example.test', 'content-type':'application/x-www-form-urlencoded'}});
    const res = {status: 200, headers: {}, setHeader(name,value) { this.headers[name] = value; },
      writeHead(status, headers) {this.status = status; Object.assign(this.headers, headers);},
      end(body = '') { this.body = String(body); }};
    await handler(req, res);
    return res;
  }
  const badge = /SYMULACJA/;
  assert.equal((await request('GET','/')).headers.Location, '/login');
  assert.match((await request('GET','/login')).body, badge);
  assert.equal((await request('POST','/simulate')).headers.Location, '/login');
  assert.equal((await request('POST','/login',{email,password:'wrong'})).status,401);
  const login = await request('POST','/login',{email,password});
  assert.equal(login.status,303);
  assert.equal(login.headers.Location,'/');
  const header = login.headers['Set-Cookie'];
  assert.match(header,/HttpOnly/);
  assert.match(header,/Secure/);
  assert.match(header,/SameSite=Strict/);
  const cookie = header.split(';')[0];
  const panel = await request('GET','/',{},cookie);
  assert.match(panel.body,badge);
  assert.match(panel.body,/Pobierz rynek i przelicz pozycję/);
  assert.match(panel.body,/Aerodrome/);
  assert.equal((await request('GET','/wallet',{},cookie)).status,404);
  assert.match(panel.body,/id="wallet"[^>]*>Połącz portfel/);
  assert.match(panel.body,/id="wallet-choices"[^>]*hidden/);
  assert.match(panel.body,/<script type="module" src="\/panel\.mjs">/);
  assert.match(panel.headers['Content-Security-Policy'],/script-src 'self'/);
  assert.doesNotMatch(panel.headers['Content-Security-Policy'],/unsafe|connect-src|\*/);
  assert.doesNotMatch((await request('GET','/login')).body,/<script/);
  for (const file of ['/wallet.mjs','/panel.mjs']) {
    const asset = await request('GET',file);
    assert.equal(asset.status,200);
    assert.match(asset.headers['Content-Type'],/^text\/javascript/);
  }
  let offline=false;
  const word = n => '0x'+BigInt(n).toString(16).padStart(64,'0');
  const hashBlock='0x'+'a'.repeat(64);
  t.mock.method(globalThis,'fetch',async (_url,options)=>{
    const {method,params}=JSON.parse(options.body);
    if (offline) throw Error('offline');
    const words={'0x0dfe1681':'0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
      '0xd21220a7':'0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf','0x3850c7bd':2n**96n,
      '0xf3058399':0,'0x46141319':0,'0x1a686502':100};
    let result;
    if (method==='eth_chainId') result='0x2105';
    else if (method==='eth_getBlockByNumber') result={number:'0x10',hash:hashBlock,timestamp:word(Math.floor(Date.now()/1000))};
    else {
      assert.equal(method,'eth_call');
      assert.deepEqual(params[1],{blockHash:hashBlock,requireCanonical:true});
      result=word(words[params[0].data]);
    }
    return {ok:true,json:async()=>({result})};
  });
  assert.equal((await request('POST','/simulate',{},cookie)).headers.Location,'/');
  const ledger=()=>readFileSync(join(dir,'base-paper-v1.json'),'utf8');
  const saved=ledger();
  const row=JSON.parse(saved).history[0];
  assert.equal(row.decision,'OPEN');
  assert.equal(row.equity,10000);
  assert.equal(row.price,100);
  await request('POST','/simulate',{},cookie);
  assert.equal(ledger(),saved);
  offline=true;
  assert.equal((await request('POST','/simulate',{},cookie)).status,503);
  assert.equal(ledger(),saved);
  assert.match((await request('GET','/',{},cookie)).body,/<time>/);
  const logout = await request('POST','/logout',{},cookie);
  assert.match(logout.headers['Set-Cookie'],/Max-Age=0/);
  assert.equal((await request('GET','/',{},cookie)).headers.Location,'/login');
  const restarted = (await import('../demo/server.mjs?restart-test')).handleRequest;
  const nextLogin = await request('POST','/login',{email,password},'',restarted);
  const nextCookie = nextLogin.headers['Set-Cookie'].split(';')[0];
  assert.match((await request('GET','/',{},nextCookie,restarted)).body,/<time>/);
});
