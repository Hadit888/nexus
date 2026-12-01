import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCsv, runBacktest } from '../scripts/backtest.mjs';

const flat = Array.from({ length: 20 }, (_, i) => ({ t: i, close: 60000, volume: 1e6 }));

test('Backtest: płaska cena w zakresie daje opłaty, zero przestawień i wynik równy trzymaniu plus opłaty', () => {
  const r = runBacktest(flat, { halfWidth: 0.05 });
  assert.equal(r.rebalances, 0);
  assert.equal(r.costs, 0);
  assert.ok(r.fees > 0);
  assert.ok(Math.abs(r.versus - r.fees) < 1e-6);
  assert.equal(r.inRangeShare, 1);
});

test('Backtest: wyjście ceny z zakresu wymusza przestawienie z kosztem, bez opłat poza zakresem', () => {
  const run = [...flat.slice(0, 5), ...Array.from({ length: 5 }, (_, i) => ({ t: 5 + i, close: 70000, volume: 1e6 }))];
  const r = runBacktest(run, { halfWidth: 0.05 });
  assert.equal(r.rebalances, 1);
  assert.ok(r.costs > 0.25);
});

test('Backtest: ciaśniejszy zakres przy płaskiej cenie zarabia więcej opłat niż szeroki', () => {
  assert.ok(runBacktest(flat, { halfWidth: 0.02 }).fees > runBacktest(flat, { halfWidth: 0.1 }).fees);
});

test('Backtest: parseCsv czyta znacznik czasu, cenę i wolumen', () => {
  assert.deepEqual(parseCsv('1,60000.5,1000\n2,61000,2000'), [{ t: 1, close: 60000.5, volume: 1000 }, { t: 2, close: 61000, volume: 2000 }]);
});

test('Backtest: cierpliwość odracza przestawienie, a wariant zastakowany liczy AERO zamiast opłat', () => {
  const run = [...flat.slice(0, 5), ...Array.from({ length: 3 }, (_, i) => ({ t: 5 + i, close: 70000, volume: 1e6 })), ...flat.slice(8)];
  assert.equal(runBacktest(run, { halfWidth: 0.05, patience: 0 }).rebalances, 2);
  assert.equal(runBacktest(run, { halfWidth: 0.05, patience: 5 }).rebalances, 0);
  const staked = runBacktest(flat.map((c, i) => ({ ...c, t: i * 14400 })), { halfWidth: 0.05, emissionApr: 0.5 });
  assert.equal(staked.fees, 0);
  assert.ok(staked.emissions > 0);
});
