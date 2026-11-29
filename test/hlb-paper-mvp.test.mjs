import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createApp} from '../api/app.mjs';
import {
  advancePaperTransfer, createPaperLedger, createPaperPlan, evaluatePaperPlan,
} from '../backend/src/bots/hybrid-liquidity/rotation.ts';

const now = Date.UTC(2026, 10, 28);

function migrate(plan) {
  let ledger = createPaperLedger(plan);
  for (let step = 0; step < 4; step++) {
    ledger = advancePaperTransfer(plan, ledger, now, step);
  }
  return ledger;
}

for (const [scenario, expected] of [['opportunity', 'migrate'], ['costly', 'hold']]) {
  test('10,000 USD paper fixture: ' + scenario, () => {
    const plan = createPaperPlan(scenario, 10_000, now);
    const result = evaluatePaperPlan(plan, now);
    assert.equal(result.decision, expected);
    assert.deepEqual(new Set(result.candidates.map(choice => choice.decision)),
      new Set(['hold', 'rerange', 'switch-pool', 'migrate']));
    assert.equal(createPaperLedger(plan).balanceUsd, 10_000);
  });
}

for (const [condition, invalidate] of [
  ['stale market data', plan => { plan.observedAtMs = now - 86_400_000; }],
  ['expired quote', plan => { plan.quoteExpiresAtMs = now - 1; }],
  ['cost limit', plan => { plan.limits.maxCostUsd = 0; }],
]) {
  test(condition + ' prevents starting paper migration', () => {
    const plan = createPaperPlan('opportunity', 10_000, now);
    invalidate(plan);
    assert.equal(evaluatePaperPlan(plan, now).decision, 'hold');
    const initial = createPaperLedger(plan);
    assert.deepEqual(advancePaperTransfer(plan, initial, now, 0), initial);
  });
}

test('interrupted paper transfer resumes after persisted checkpoint with exactly-once debits', () => {
  const plan = createPaperPlan('opportunity', 10_000, now);
  const final = migrate(plan);
  assert.equal(final.nextStep, 4);
  assert.ok(final.balanceUsd > 0 && final.balanceUsd < 10_000);

  for (let restart = 1; restart <= 4; restart++) {
    let ledger = createPaperLedger(plan);
    for (let i = 0; i < restart; i++) ledger = advancePaperTransfer(plan, ledger, now, i);
    const checkpoint = JSON.parse(JSON.stringify(ledger));
    ledger = advancePaperTransfer(plan, checkpoint, now, restart - 1);
    assert.deepEqual(ledger, checkpoint);
    for (let i = restart; i < 4; i++) ledger = advancePaperTransfer(plan, ledger, now, i);
    assert.deepEqual(ledger, final);
  }
});

test('dashboard endpoints run both paper scenarios without network or wallet access', async () => {
  let requests = 0;
  const app = createApp({env: {}, clock: () => now, fetcher: async () => {
    requests++;
    throw new Error('Paper fixture attempted external access');
  }});
  for (const [scenario, decision] of [['opportunity', 'migrate'], ['costly', 'hold']]) {
    const route = await app({method: 'GET', path: '/api/hlb/rotation?scenario=' + scenario});
    assert.equal(route.status, 200);
    const result = await route.json();
    assert.equal(result.capitalUsd, 10_000);
    assert.equal(result.mode, 'paper');
    assert.equal(result.decision, decision);
    assert.ok(result.reason);
    assert.equal(result.provenance, 'fixture');
    const migration = scenario === 'opportunity';
    assert.equal(result.capitalLocation, migration ? 'Solana/Orca' : 'Base/Aerodrome');
    assert.equal(result.balanceUsd, migration ? 9_988 : 10_000);
    assert.equal(result.totalCostUsd, migration ? 12 : 0);
    assert.equal(result.endingValueUsd, migration ? 10_348.71 : 10_156.16);
    assert.equal(result.simulatedSteps.length, migration ? 4 : 0);
  }
  assert.equal(requests, 0);
});

for (const action of ['rerange', 'switch-pool']) {
  test('engine can prefer ' + action + ' when the local opportunity improves', () => {
    const plan = createPaperPlan('opportunity', 10_000, now);
    const candidate = plan.candidates.find(row => row.decision === action);
    candidate.feesApr += 80;
    assert.equal(evaluatePaperPlan(plan, now).decision, action);
  });
}
