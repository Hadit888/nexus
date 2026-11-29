import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createApp} from '../api/app.mjs';
import {evaluatePaperRotation} from '../backend/src/bots/hybrid-liquidity/rotation.ts';

function rotationInput() {
  return {
    capitalUsd: 3650,
    horizonDays: 10,
    source: {chain: 'base', annualNetYieldPct: 5},
    destination: {chain: 'solana', annualNetYieldPct: 30},
    costsUsd: {exit: 1, swap: 2, bridge: 3, entry: 4},
    minAdvantageUsd: 14,
  };
}

test('paper rotation prices the full move over the specified horizon', () => {
  const input = rotationInput();
  const decision = evaluatePaperRotation(input);

  assert.equal(decision.mode, 'paper');
  assert.equal(decision.action, 'rotate');
  assert.equal(decision.source.chain, 'base');
  assert.equal(decision.destination.chain, 'solana');
  assert.equal(decision.totalCostUsd, 10);
  assert.ok(Math.abs(decision.estimatedAdvantageUsd - 15) < 1e-9);
});

test('paper rotation holds at the minimum advantage and when bridge costs erase it', () => {
  const input = rotationInput();
  const atMinimum = evaluatePaperRotation({...input, minAdvantageUsd: 15});
  assert.equal(atMinimum.action, 'hold');

  const costly = evaluatePaperRotation({
    ...input,
    costsUsd: {...input.costsUsd, bridge: 30},
  });
  assert.equal(costly.action, 'hold');
  assert.ok(costly.estimatedAdvantageUsd < 0);
});

test('paper rotation holds when decimal inputs produce an advantage equal to the threshold', () => {
  const input = rotationInput();
  const decision = evaluatePaperRotation({
    ...input,
    source: {...input.source, annualNetYieldPct: 1.2},
    destination: {...input.destination, annualNetYieldPct: 1.3},
    costsUsd: {exit: 0, swap: 0, bridge: 0, entry: 0},
    minAdvantageUsd: 0.10,
  });

  assert.ok(Math.abs(decision.estimatedAdvantageUsd - 0.10) < 1e-12);
  assert.equal(decision.action, 'hold');
});

test('paper rotation models negative yields and rejects invalid inputs', () => {
  const input = rotationInput();
  const lowerYield = evaluatePaperRotation({
    ...input,
    destination: {...input.destination, annualNetYieldPct: -10},
  });
  assert.equal(lowerYield.action, 'hold');
  assert.ok(lowerYield.estimatedAdvantageUsd < -10);

  for (const invalid of [
    {...input, capitalUsd: -1},
    {...input, capitalUsd: Infinity},
    {...input, horizonDays: NaN},
    {...input, horizonDays: -1},
    {...input, minAdvantageUsd: -1},
    {...input, costsUsd: {...input.costsUsd, bridge: -1}},
    {...input, costsUsd: {...input.costsUsd, swap: Infinity}},
    {...input, destination: {...input.destination, annualNetYieldPct: Infinity}},
    {...input, destination: {...input.destination, chain: 'base'}},
  ]) {
    assert.throws(() => evaluatePaperRotation(invalid));
  }
});

test('GET rotation exposes a repeatable paper scenario through the app without fetching', async () => {
  let calls = 0;
  const app = createApp({
    env: {},
    clock: () => Date.UTC(2026, 10, 28),
    fetcher: async () => {
      calls++;
      throw new Error('Unexpected network access');
    },
  });

  const request = {method: 'GET', path: '/api/hlb/rotation'};
  const firstResponse = await app(request);
  assert.equal(firstResponse.status, 200);

  const first = await firstResponse.json();
  assert.equal(first.mode, 'paper');
  assert.ok(['rotate', 'hold'].includes(first.action));
  assert.equal(first.source.chain, 'base');
  assert.equal(first.destination.chain, 'solana');
  assert.ok(Number.isFinite(first.estimatedAdvantageUsd));

  const secondResponse = await app(request);
  assert.equal(secondResponse.status, 200);
  assert.deepEqual(await secondResponse.json(), first);
  assert.equal(calls, 0);
});
