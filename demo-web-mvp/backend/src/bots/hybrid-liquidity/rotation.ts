export type Chain = 'base' | 'solana';
const venues = {
  base: {pool: 'Base/Aerodrome', cash: 'Base/cash', other: 'solana'},
  solana: {pool: 'Solana/Orca', cash: 'Solana/cash', other: 'base'},
} as const;
export type PaperRotationInput = {
  capitalUsd: number;
  horizonDays: number;
  source: { chain: Chain; annualNetYieldPct: number };
  destination: { chain: Chain; annualNetYieldPct: number };
  costsUsd: { exit: number; swap: number; bridge: number; entry: number };
  minAdvantageUsd: number;
};

export function evaluatePaperRotation(input: PaperRotationInput) {
  const { capitalUsd, horizonDays, source, destination, costsUsd, minAdvantageUsd } = input;
  if (!Number.isFinite(capitalUsd) || capitalUsd <= 0 || !Number.isFinite(horizonDays) || horizonDays <= 0) {
    throw new Error('Paper rotation requires positive, finite capital and horizon');
  }
  if (!Object.hasOwn(venues, source?.chain) || venues[source.chain].other !== destination?.chain) {
    throw new Error('Paper rotation requires distinct Base and Solana chains');
  }
  if (!Number.isFinite(source.annualNetYieldPct) || !Number.isFinite(destination.annualNetYieldPct)) {
    throw new Error('Paper rotation requires finite annual yield estimates');
  }
  const costs = [costsUsd?.exit, costsUsd?.swap, costsUsd?.bridge, costsUsd?.entry];
  if (![...costs, minAdvantageUsd].every(amount => Number.isFinite(amount) && amount >= 0)) {
    throw new Error('Paper rotation costs and minimum advantage must be finite and non-negative');
  }

  const totalCostUsd = costs.reduce((total, cost) => total + cost, 0);
  const capitalPerAnnualPercent = capitalUsd * (horizonDays / 365) / 100;
  const sourceReturnUsd = capitalPerAnnualPercent * source.annualNetYieldPct;
  const destinationReturnUsd = capitalPerAnnualPercent * destination.annualNetYieldPct;
  const estimatedAdvantageUsd = destinationReturnUsd - sourceReturnUsd - totalCostUsd;
  if (![totalCostUsd, sourceReturnUsd, destinationReturnUsd, estimatedAdvantageUsd].every(Number.isFinite)) {
    throw new Error('Paper rotation calculation exceeds the supported numeric range');
  }

  // A nominal tie must stay on the source, even if floating-point arithmetic moves it slightly above the threshold.
  const comparisonScale = Math.max(Math.abs(sourceReturnUsd), Math.abs(destinationReturnUsd), totalCostUsd, minAdvantageUsd);
  const roundingAllowanceUsd = Number.EPSILON * 8 * comparisonScale;
  const canRotate = estimatedAdvantageUsd - minAdvantageUsd > roundingAllowanceUsd;
  return {
    mode: 'paper' as const,
    action: canRotate ? 'rotate' as const : 'hold' as const,
    reason: canRotate ? 'advantage-above-minimum' : 'insufficient-advantage',
    capitalUsd,
    horizonDays,
    source: { chain: source.chain, annualNetYieldPct: source.annualNetYieldPct },
    destination: { chain: destination.chain, annualNetYieldPct: destination.annualNetYieldPct },
    sourceReturnUsd,
    destinationReturnUsd,
    totalCostUsd,
    estimatedAdvantageUsd,
    minAdvantageUsd,
  };
}

type Decision = 'hold' | 'rerange' | 'switch-pool' | 'migrate';
type Scenario = 'opportunity' | 'costly';
const steps = ['exit', 'swap', 'bridge', 'entry'] as const;
const cents = (value: number) => Math.round(value * 100) / 100;
const dayMs = 86_400_000;

// All APR inputs are simple annual percentages. Prices and BTC delta are held constant
// in the two fixtures; uncertainty reduces the fee/reward estimate before comparison.
export function createPaperPlan(scenario: Scenario = 'opportunity', capitalUsd = 10_000, now = Date.now(), sourceChain: Chain = 'base') {
  if (!Object.hasOwn(venues, sourceChain)) throw new Error('Unknown source chain');
  if (!['opportunity', 'costly'].includes(scenario)) throw new Error('Unknown paper scenario');
  if (!Number.isFinite(capitalUsd) || capitalUsd < 0.01 || capitalUsd > 1e9) throw new Error('Invalid paper capital');
  capitalUsd = cents(capitalUsd);
  function candidate(decision: Decision, feesApr: number, rewardsApr: number, slipBps: number, bridge: number, hoursOffline: number) {
    const active = decision !== 'hold';
    return {
      decision, feesApr, rewardsApr, uncertaintyApr: 1, btcExposure: 0.5, hoursOffline,
      costsUsd: {exit: active ? 1 : 0, swap: cents(capitalUsd * slipBps / 10_000), bridge, entry: active ? 1 : 0},
    };
  }
  return {
    sourceChain, capitalUsd, horizonDays: 30, observedAtMs: now, quoteExpiresAtMs: now + 60_000,
    limits: {maxDataAgeMs: 300_000, maxCostUsd: capitalUsd * 0.05, maxBtcExposure: 0.6, minAdvantageUsd: 5},
    candidates: [
      candidate('hold', 16, 4, 0, 0, 0),
      candidate('rerange', 17, 3, 2, 0, 0.1),
      candidate('switch-pool', 14, 6, 3, 0, 0.2),
      candidate('migrate', 35, 10, 5, scenario === 'costly' ? 225 : 5, 1),
    ],
  };
}

type Plan = ReturnType<typeof createPaperPlan>;
export function evaluatePaperPlan(plan: Plan, now: number) {
  const limits = plan.limits;
  const dataFresh = Number.isFinite(now) && Number.isFinite(plan.observedAtMs) &&
    now >= plan.observedAtMs && now - plan.observedAtMs <= limits.maxDataAgeMs;
  const quoteValid = Number.isFinite(plan.quoteExpiresAtMs) && now < plan.quoteExpiresAtMs;
  const estimates = plan.candidates.map(row => {
    const costUsd = cents(steps.reduce((sum, step) => sum + row.costsUsd[step], 0));
    const apr = row.feesApr + row.rewardsApr - row.uncertaintyApr;
    const workingDays = Math.max(0, plan.horizonDays - row.hoursOffline / 24);
    const netReturnUsd = cents((plan.capitalUsd - costUsd) * apr / 100 * workingDays / 365 - costUsd);
    const valid = steps.every(step => Number.isFinite(row.costsUsd[step]) && row.costsUsd[step] >= 0) &&
      [row.feesApr,row.rewardsApr,row.uncertaintyApr,row.btcExposure,row.hoursOffline,netReturnUsd].every(Number.isFinite) &&
      row.hoursOffline >= 0 && row.uncertaintyApr >= 0;
    const eligible = valid && costUsd <= limits.maxCostUsd && costUsd < plan.capitalUsd &&
      row.btcExposure >= 0 && row.btcExposure <= limits.maxBtcExposure;
    return { decision: row.decision, costUsd, netReturnUsd, eligible, valid };
  });
  const hold = estimates.find(row => row.decision === 'hold');
  if (!hold) throw new Error('Missing hold benchmark');
  const candidates = estimates.map(row => ({...row, advantageUsd: cents(row.netReturnUsd - hold.netReturnUsd)}));
  let best = candidates.find(row => row.decision === 'hold')!;
  const validLimits = Object.values(limits).every(n => Number.isFinite(n) && n >= 0);
  const reliable = estimates.every(row => row.valid) && Number.isFinite(plan.horizonDays) && plan.horizonDays > 0;
  if (dataFresh && reliable && quoteValid && validLimits && hold.eligible) {
    for (const row of candidates) {
      if (row.eligible && row.advantageUsd > limits.minAdvantageUsd && row.advantageUsd > best.advantageUsd) best = row;
    }
  }
  const reason = !dataFresh || !reliable ? 'stale-market' : !quoteValid ? 'expired-quote' : best.decision !== 'hold' ? 'advantage-above-minimum' :
    !validLimits || !hold.eligible || candidates.some(row => !row.eligible && row.advantageUsd > limits.minAdvantageUsd) ? 'risk-limit' : 'insufficient-advantage';
  return { decision: best.decision, reason, candidates, selected: best };
}

type PaperLedger = {
  planKey: string;
  nextStep: number;
  balanceUsd: number;
  location: (typeof venues)[Chain]['cash' | 'pool'];
  decision: Decision;
};

export function createPaperLedger(plan: Plan): PaperLedger {
  return { planKey: JSON.stringify(plan), nextStep: 0, balanceUsd: plan.capitalUsd, location: venues[plan.sourceChain ?? 'base'].pool, decision: 'hold' };
}

// Immutable checkpoint. Persist the returned ledger; replaying an acknowledged step
// is a no-op. A new quote cannot be substituted part-way through an execution.
export function advancePaperTransfer(plan: Plan, ledger: ReturnType<typeof createPaperLedger>, now: number, step: number) {
  if (ledger.planKey !== JSON.stringify(plan)) throw new Error('Checkpoint belongs to another plan');
  if (!Number.isInteger(step) || step < 0 || step >= steps.length || step > ledger.nextStep) throw new Error('Invalid paper step');
  if (step < ledger.nextStep) return ledger;
  const decision = step === 0 ? evaluatePaperPlan(plan, now).decision : ledger.decision;
  if (decision === 'hold') return ledger;
  const row = plan.candidates.find(item => item.decision === decision)!;
  const origin = venues[plan.sourceChain ?? 'base'];
  const target = decision === 'migrate' ? venues[origin.other] : origin;
  const locations = [origin.cash, origin.cash, target.cash, target.pool];
  return {...ledger, decision, nextStep: step + 1, location: locations[step], balanceUsd: cents(ledger.balanceUsd - row.costsUsd[steps[step]])};
}

export function paperRotationDemo(scenario: Scenario = 'opportunity', capitalUsd = 10_000, sourceChain: Chain = 'base') {
  const now = Date.UTC(2026, 10, 28);
  const plan = createPaperPlan(scenario, capitalUsd, now, sourceChain);
  const evaluation = evaluatePaperPlan(plan, now);
  const selected = evaluation.selected;
  const source = plan.candidates[0], destination = plan.candidates[3];
  let ledger = createPaperLedger(plan);
  if (selected.decision !== 'hold') {
    for (let step = 0; step < steps.length; step++) ledger = advancePaperTransfer(plan, ledger, now, step);
  }
  return {
    ...evaluation, mode: 'paper', provenance: 'fixture', scenario,
    action: selected.decision === 'hold' ? 'hold' : 'rotate',
    capitalUsd: plan.capitalUsd, horizonDays: plan.horizonDays, minAdvantageUsd: plan.limits.minAdvantageUsd,
    source: {chain: sourceChain, annualNetYieldPct: source.feesApr + source.rewardsApr - source.uncertaintyApr},
    destination: {chain: venues[sourceChain].other, annualNetYieldPct: destination.feesApr + destination.rewardsApr - destination.uncertaintyApr},
    costsUsd: destination.costsUsd, sourceReturnUsd: evaluation.candidates[0].netReturnUsd,
    destinationReturnUsd: cents(evaluation.candidates[3].netReturnUsd + evaluation.candidates[3].costUsd),
    estimatedAdvantageUsd: evaluation.candidates[3].advantageUsd,
    totalCostUsd: selected.costUsd, estimatedNetReturnUsd: selected.netReturnUsd,
    endingValueUsd: cents(plan.capitalUsd + selected.netReturnUsd), capitalLocation: ledger.location,
    balanceUsd: ledger.balanceUsd, simulatedSteps: steps.slice(0, ledger.nextStep),
  };
}
