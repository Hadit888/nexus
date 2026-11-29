import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

const node = () => ({
  children:[],listeners:new Map(),value:'',textContent:'',attributes:new Map(),
  querySelectorAll() { return []; },
  scrollIntoView() {}, focus() {},
  addEventListener(event,callback) { this.listeners.set(event,callback); },
  setAttribute(key,value) { this.attributes.set(key,value); },
  replaceChildren() { this.children = []; this.textContent = ''; },
  append(child) { this.children.push(child); },
  set selectedIndex(index) { this.value = this.children[index]?.value || ''; },
});

test('MVP offline preview renders dashboard, changes ranking and runs the demo analyst',async () => {
  const html = await readFile(new URL('../preview-mvp.html',import.meta.url),'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const elements = new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,node()]));
  elements.get('sort').value = 'tvl';
  elements.get('pool-type').value = 'all';
  elements.get('history-metric').value = 'price';
  elements.get('reward').value = '-50';
  elements.get('ratio').value = '50';
  runInNewContext(script,{
    document:{getElementById:id=>elements.get(id),createElement:node},
    window:{addEventListener() {}}, URLSearchParams,
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(elements.get('status').textContent,/SYMULACJA/);
  assert.equal(elements.get('rows').children.length,4);
  assert.equal(elements.get('comparison').children.length,2);
  assert.equal(elements.get('metrics').children.length,4);
  const firstRow = elements.get('rows').children[0];
  firstRow.children.at(-1).children[0].listeners.get('click')();
  assert.equal(elements.get('pool-b').value,'demo-1');
  elements.get('pool-type').value = 'concentrated';
  elements.get('pool-type').listeners.get('change')();
  assert.equal(elements.get('rows').children.length,1);
  elements.get('pool-type').value = 'all';
  elements.get('analyst-select').value = 'demo-2';
  elements.get('analyst-select').listeners.get('change')();
  assert.equal(elements.get('pool-a').value,'demo-2');
  assert.match(elements.get('analyst-risk').textContent,/relacja cen/);
  elements.get('filter').value = 'token-a';
  elements.get('filter').listeners.get('input')();
  assert.equal(elements.get('rows').children.length,1);
  await elements.get('ask').listeners.get('click')();
  assert.equal(elements.get('analysis').children[0].textContent,'Analiza regułowa');
});
