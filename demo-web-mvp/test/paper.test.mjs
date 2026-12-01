import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advance} from '../demo/paper.mjs';
const m=(block,price,growth=0n)=>({block,price,timestamp:block*86400000,growth:[String(growth),'0']});
test('Stable market accrues observed fee growth exactly once',()=>{
  const a=advance(null,m(1,100));
  const b=advance(a,m(2,100,2n**118n));
  const row=b.history[0];
  assert.ok(row.fees>0);
  assert.equal(row.il,0);
  assert.ok(Math.abs(row.versus-row.fees)<1e-8);
  assert.equal(advance(b,m(2,100)),b);
  assert.equal(advance(b,m(1,100)),b);
  assert.equal(advance(b,{...m(3,100),timestamp:b.market.timestamp+1000}),b);
});
test('Price jump realizes LP divergence; exit and reentry charge costs once',()=>{
  const a=advance(null,m(1,100));
  const b=advance(a,m(2,400));
  const r=b.history[0];
  assert.equal(r.decision,'EXIT');
  assert.equal(r.il,-5000);
  assert.equal(r.hold,25000);
  assert.equal(r.versus,r.il-r.cost);
  const c=advance(b,m(3,400,2n**122n));
  assert.equal(c.history[0].decision,'ENTER');
  assert.equal(c.history[0].fees,0);
  assert.ok(Math.abs(c.history[0].equity-r.equity+c.history[0].cost)<1e-8);
  assert.equal(c.history[0].il,r.il);
});
