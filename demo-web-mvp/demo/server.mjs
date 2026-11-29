import { createServer } from 'node:http';
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { createPaperPlan, evaluatePaperPlan } from '../backend/src/bots/hybrid-liquidity/rotation.ts';
import { dashboardPage, loginPage } from './views.mjs';

const derive = promisify(scrypt);
const { DEMO_EMAIL: email, DEMO_PASSWORD_HASH: hash, SESSION_SECRET: secret } = process.env;
if (!email || !/^[a-f\d]{32}:[a-f\d]{128}$/i.test(hash ?? '') || (secret?.length ?? 0) < 32) {
  throw new Error('Skonfiguruj DEMO_EMAIL, DEMO_PASSWORD_HASH i SESSION_SECRET zgodnie z README.');
}
const [salt, digest] = hash.split(':').map(part => Buffer.from(part, 'hex'));
const secure = process.env.NODE_ENV === 'production';
const cookieFlags = '; Path=/; HttpOnly; SameSite=Strict' + (secure ? '; Secure' : '');
const ttl = 8 * 60 * 60;
const sessions = new Map();
const storage = process.env.DATA_DIR || './demo-data';
mkdirSync(storage, { recursive: true });
const historyFile = join(storage, 'history.json');
let history;
try {
  history = JSON.parse(readFileSync(historyFile, 'utf8'));
  if (!Array.isArray(history)) throw new Error('Niepoprawna historia.');
  history = history.slice(0, 30);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  history = [];
}

const sign = id => createHmac('sha256', secret).update(id).digest('hex');
function session(req) {
  const token = /(?:^|;\s*)alvaro_session=([a-f\d]{48})\.([a-f\d]{64})(?:;|$)/.exec(req.headers.cookie || '');
  if (!token || !timingSafeEqual(Buffer.from(token[2]), Buffer.from(sign(token[1])))) return;
  if (sessions.get(token[1]) > Date.now()) return token[1];
  sessions.delete(token[1]);
}
function denied(status) { return Object.assign(new Error('request rejected'), {status}); }
async function form(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') throw denied(415);
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) throw denied(413);
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

function recordSimulation() {
  const now = Date.now();
  const plan = createPaperPlan('opportunity', 10000, now, 'base');
  plan.candidates = plan.candidates.filter(row => ['switch-pool', 'hold'].includes(row.decision));
  // Each click is an independent comparison with the same example starting position.
  const evaluation = evaluatePaperPlan(plan, now);
  const hold = evaluation.candidates.find(row => row.decision === 'hold');
  const rotate = evaluation.candidates.find(row => row.decision === 'switch-pool');
  const row = {at: new Date(now).toISOString(), decision: evaluation.decision,
    advantage: rotate.advantageUsd, cost: rotate.costUsd, holdNet: hold.netReturnUsd, rotateNet: rotate.netReturnUsd};
  const next = [row, ...history.slice(0, 29)];
  writeFileSync(historyFile + '.tmp', JSON.stringify(next), {mode: 0o600});
  renameSync(historyFile + '.tmp', historyFile);
  history = next;
}

let pendingLogins = 0;
export async function handleRequest(req, res) {
  const html = (status, body) => {
    res.writeHead(status, {'Content-Type': 'text/html; charset=utf-8'});
    res.end(body);
  };
  const redirect = target => { res.writeHead(303, {Location: target}); res.end(); };
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  try {
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && path === '/style.css') {
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
      return res.end(readFileSync(new URL('./style.css', import.meta.url)));
    }
    const id = session(req);
    if (req.method === 'GET' && path === '/') return id ? html(200, dashboardPage(history)) : redirect('/login');
    if (req.method === 'GET' && path === '/login') return id ? redirect('/') : html(200, loginPage());
    if (req.method !== 'POST' || !['/login', '/logout', '/simulate'].includes(path)) throw denied(404);
    const origin = req.headers.origin;
    if (req.headers['sec-fetch-site'] === 'cross-site' ||
        (origin && origin !== (secure ? 'https://' : 'http://') + req.headers.host)) throw denied(403);
    if (path === '/login') {
      const params = await form(req);
      if (pendingLogins >= 4) throw denied(429);
      pendingLogins++;
      let ok;
      try {
        const candidate = await derive(params.get('password') ?? '', salt, 64);
        ok = timingSafeEqual(candidate, digest) && params.get('email')?.trim().toLowerCase() === email.trim().toLowerCase();
      } finally { pendingLogins--; }
      if (!ok) return html(401, loginPage('Niepoprawny e-mail lub hasło.'));
      if (id) sessions.delete(id);
      const newId = randomBytes(24).toString('hex');
      if (sessions.size >= 2048) sessions.delete(sessions.keys().next().value);
      sessions.set(newId, Date.now() + ttl * 1000);
      res.setHeader('Set-Cookie', 'alvaro_session=' + newId + '.' + sign(newId) + '; Max-Age=' + ttl + cookieFlags);
      return redirect('/');
    }
    if (!id) return redirect('/login');
    if (path === '/logout') {
      sessions.delete(id);
      res.setHeader('Set-Cookie', 'alvaro_session=; Max-Age=0' + cookieFlags);
      return redirect('/login');
    }
    recordSimulation();
    return redirect('/');
  } catch (error) {
    return html(error.status || 500, loginPage(error.status ? 'Żądanie zostało odrzucone.' : 'Operacja chwilowo niedostępna.'));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createServer(handleRequest);
  server.listen(Number(process.env.PORT || 4174), process.env.HOST || '0.0.0.0', () => {
    process.stdout.write('AlvaroFi demo: port ' + server.address().port + '\n');
  });
}
