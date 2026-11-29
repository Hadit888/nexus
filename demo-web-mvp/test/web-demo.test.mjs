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
  const badge = /SYMULACJA, dane przykładowe/;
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
  assert.match(panel.body,/Uruchom symulację rotacji/);
  assert.match(panel.body,/Aerodrome/);
  assert.equal((await request('GET','/wallet',{},cookie)).status,404);
  assert.equal((await request('POST','/simulate',{},cookie)).headers.Location,'/');
  const history = JSON.parse(readFileSync(join(dir,'history.json'),'utf8'));
  assert.equal(history.length,1);
  const row = history[0];
  assert.equal(row.decision,row.advantage > 5 ? 'switch-pool' : 'hold');
  assert.equal(row.advantage, Math.round((row.rotateNet-row.holdNet)*100)/100);
  assert.ok(row.cost > 0);
  assert.match((await request('GET','/',{},cookie)).body,/<time>/);
  const logout = await request('POST','/logout',{},cookie);
  assert.match(logout.headers['Set-Cookie'],/Max-Age=0/);
  assert.equal((await request('GET','/',{},cookie)).headers.Location,'/login');
  const restarted = (await import('../demo/server.mjs?restart-test')).handleRequest;
  const nextLogin = await request('POST','/login',{email,password},'',restarted);
  const nextCookie = nextLogin.headers['Set-Cookie'].split(';')[0];
  assert.match((await request('GET','/',{},nextCookie,restarted)).body,/<time>/);
});
