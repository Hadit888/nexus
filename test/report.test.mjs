import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

test('builds a report and exercises filter, comparison and scenario in a simulated DOM', async () => {
  const directory = await mkdtemp(join(tmpdir(),'alvarofi-'));
  try {
    const input = join(directory,'input.json');
    const output = join(directory,'report.html');
    const row = {chain:'Base',project:'aerodrome-v1',pool:'a',symbol:'USDC </script> $& <test>',tvlUsd:350000,apy:11,apyBase:3,apyReward:8};
    await writeFile(input,JSON.stringify({data:[row,{...row,pool:'b',symbol:'WETH',apyReward:null}]}));
    const build = fileURLToPath(new URL('../src/build.mjs',import.meta.url));
    execFileSync(process.execPath,[build,input,output]);
    const html = await readFile(output,'utf8');
    assert.equal(html.match(/<\/script>/g).length,1);
    const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

    const element = () => ({
      children:[], listeners:{}, value:'', textContent:'',
      append(child) { this.children.push(child); },
      replaceChildren() { this.children = []; },
      addEventListener(name,handler) { this.listeners[name] = handler; },
      set selectedIndex(index) { this.value = this.children[index].value; },
    });
    const elements = {};
    const ids = ['source','rows','count','filter','sort','pool-a','pool-b','change','pct','comparison'];
    for (const id of ids) elements[id] = element();
    elements.sort.value = 'tvl';
    elements.change.value = '-50';
    const originalAppend = elements['pool-a'].append;
    elements['pool-a'].append = function (child) {
      originalAppend.call(this,child);
      if (this.children.length === 1) Object.defineProperty(this,'value',{get:() => child.value});
    };
    runInNewContext(script,{document:{getElementById:id=>elements[id],createElement:element}});
    assert.equal(elements.rows.children.length,2);
    assert.match(elements.comparison.children[0].children[2].textContent,/4%/);
    assert.match(elements.comparison.children[1].children[2].textContent,/Brak danych/);
    elements.filter.value = 'weth';
    elements.filter.listeners.input();
    assert.equal(elements.rows.children.length,1);
    elements.change.value = '-100';
    elements.change.listeners.input();
    assert.match(elements.comparison.children[0].children[2].textContent,/0%/);
  } finally { await rm(directory,{recursive:true,force:true}); }
});
