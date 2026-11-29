import { readFile, writeFile } from 'node:fs/promises';
import { readSnapshot, signals } from './market.mjs';

const root = new URL('../', import.meta.url);
const [input, output, extra] = process.argv.slice(2);
if (extra) throw new Error('Użycie: npm run build -- [wejście.json] [wyjście.html]');
if (output && !/\.html$/i.test(output)) throw new Error('Wyjście musi być plikiem HTML.');
const demo = !input;
const template = await readFile(new URL('src/report.html',root),'utf8');
const snapshot = JSON.parse(await readFile(input || new URL('data/demo.json',root),'utf8'));
const pools = readSnapshot(snapshot,{demo}).map(pool => ({...pool, signals:signals(pool)}));
const scenario = (await readFile(new URL('src/scenario.mjs',root),'utf8'))
  .replace(/^export function /gm,'function ');
const data = JSON.stringify({demo, pools, builtAt:new Date().toISOString()}).replaceAll('<','\\u003c');
const html = template.replace('/*SCENARIO*/', () => scenario).replace('/*DATA*/', () => data);
await writeFile(output || new URL(demo ? 'demo.html' : 'report.html',root), html);
console.log(demo ? 'Gotowe: demo.html (' + pools.length + ' symulowane pule)' : 'Raport gotowy. Liczba pul: ' + pools.length);
