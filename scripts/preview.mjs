import { readFile,writeFile } from 'node:fs/promises';
import { paperRotationDemo } from '../backend/src/bots/hybrid-liquidity/rotation.ts';
import { demo } from '../api/providers.mjs';
const root = new URL('../',import.meta.url);
const get = name => readFile(new URL(name,root),'utf8');
const [html,css,wallet,scenario,application] = await Promise.all(
  ['web/index.html','web/style.css','web/wallet.mjs','src/scenario.mjs','web/app.mjs'].map(get),
);
const components = (wallet+'\n'+scenario).replace(/^export /gm,'');
const app = application.replace(/^import .+;\n/gm,'').replace(/load\('live'\);\s*$/,"load('demo');");
const data = JSON.stringify(demo).replaceAll('<','\\u003c');
const rotationUI = await get('web/rotation.mjs');
const rotations = Object.fromEntries(['opportunity', 'costly'].map(id => [
  '/api/hlb/rotation?scenario=' + id, paperRotationDemo(id),
]));
const sandbox = `const fixture = ${data};
const paperFixtures = ${JSON.stringify(rotations).replaceAll('<','\\u003c')};
const fetch = async (path, options) => {
  if (Object.hasOwn(paperFixtures, path)) return {ok:true,json:async()=>paperFixtures[path]};
  if (path === '/api/pools?mode=demo') return {ok:true,json:async()=>fixture};
  if (path === '/api/analyst') {
    const pool = fixture.pools.find(p => p.id === JSON.parse(options.body).id);
    if (pool) return {ok:true,json:async()=>({kind:'rules',context:{sources:['Symulacja']},
      text:'Sprawdź udział nagród i wrażliwość na zmianę relacji cen. W tej próbce porównujesz fikcyjne dane, więc wyniki służą do poznania interfejsu.'})};
  }
  return {ok:false,json:async()=>({error:'Podgląd offline. Uruchom serwer, żeby użyć danych rynku.'})};
};`;
const result = html
  .replace('<link rel="stylesheet" href="/style.css">',()=>'<style>\n'+css+'\n</style>')
  .replace('<script type="module" src="/app.mjs"></script>','')
  .replace('<script type="module" src="/hlb.mjs"></script>','')
  .replace('<script type="module" src="/rotation.mjs"></script>','')
  .replace(/(<button[^>]*id="hlb-(?:create|scan)")/g,'$1 disabled')
  .replace('Utwórz portfel. Treasury','HLB-01 wymaga uruchomienia serwera. Treasury')
  .replace('id="live" aria-pressed="true">Rynek','id="live" disabled aria-pressed="false">Rynek · wymaga serwera')
  .replace('id="wallet">','id="wallet" disabled title="Portfel jest dostępny po uruchomieniu serwera">')
  .replace('id="wallet-button-text">Connect Wallet','id="wallet-button-text">Wallet offline')
  .replace('id="wallet-portfolio" type="button">Connect Wallet','id="wallet-portfolio" type="button" disabled>Portfel wymaga serwera')
  .replace('</body>',()=>'<script>\n'+[components,sandbox,app,'{'+rotationUI+'}'].join('\n')+'\n</script>\n</body>');
await writeFile(new URL('preview-mvp.html',root),result);
console.log('Gotowe: preview-mvp.html');
