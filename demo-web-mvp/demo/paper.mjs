import { evaluatePaperPlan } from '../backend/src/bots/hybrid-liquidity/rotation.ts';
// Full-range approximation. Raw liquidity units use 6 decimals for token0, 8 for token1.
const capital = 10000;
const day = 86400000;
function growthDelta(current, previous) {
  return Number(BigInt.asUintN(256,BigInt(current)-BigInt(previous))) / 2**128;
}
export function advance(previous, market) {
  const p = market.price;
  const initial = previous?.initial ?? {btc:capital/(2*p), usdc:capital/2};
  let pos = previous?.position ?? {mode:'LP', ...initial};
  const old = previous?.market;
  if (old && (market.block <= old.block || market.timestamp-old.timestamp < 300000)) return previous;
  let fees = previous?.fees ?? {btc:0,usdc:0};
  let costs = previous?.costs ?? 0;
  let realizedIL = previous?.realizedIL ?? 0;
  let btc=pos.btc, usdc=pos.usdc, legIL=0, earned=0, forecast=null, cost=0, decision='OPEN';
  if (old) {
    const k = pos.btc * pos.usdc;
    const liquidity = Math.sqrt(k)*1e7;
    const feeUsdc = growthDelta(market.growth[0],old.growth[0])*liquidity/1e6;
    const feeBtc = growthDelta(market.growth[1],old.growth[1])*liquidity/1e8;
    const hypotheticalFees = feeUsdc + feeBtc*p;
    if (pos.mode==='LP') {
      btc=Math.sqrt(k/p);
      usdc=btc*p;
      legIL=btc*p+usdc-(pos.btc*p+pos.usdc);
      fees={btc:fees.btc+feeBtc,usdc:fees.usdc+feeUsdc};
      earned=hypotheticalFees;
    }
    const value=btc*p+usdc;
    const potentialCost=0.25 + value*0.0005;
    // Compare the same interval for LP vs an equal-value passive basket.
    const ratio = p/old.price;
    const drag = value*(1-2*Math.sqrt(ratio)/(1+ratio));
    forecast=(hypotheticalFees-drag)*30*day/(market.timestamp-old.timestamp);
    const enter = pos.mode === 'HOLD';
    const annualPct = forecast / value * 365 / 30 * 100;
    const candidate = (decision, feesApr, cost, btcExposure) => ({
      decision, feesApr, rewardsApr:0, uncertaintyApr:0, btcExposure, hoursOffline:0,
      costsUsd:{entry:cost, exit:0, swap:0, bridge:0}
    });
    const exposure = btc*p/value;
    const plan = {
      capitalUsd:value, horizonDays:30, observedAtMs:market.timestamp,
      quoteExpiresAtMs:market.timestamp+60000,
      limits:{maxDataAgeMs:300000,maxCostUsd:value*0.05,maxBtcExposure:0.6,minAdvantageUsd:5},
      candidates:[candidate('hold', enter ? 0 : annualPct, 0, exposure),
        candidate('switch-pool', enter ? annualPct : 0, potentialCost, enter ? 0.5 : exposure)]
    };
    decision='KEEP';
    if (evaluatePaperPlan(plan,market.timestamp).decision === 'switch-pool') {
      cost=potentialCost;
      costs+=cost;
      realizedIL+=legIL;
      legIL=0;
      decision=enter?'ENTER':'EXIT';
      if (enter) pos={mode:'LP',btc:(value-cost)/(2*p),usdc:(value-cost)/2};
      else pos={mode:'HOLD',btc:btc*(1-cost/value),usdc:usdc*(1-cost/value)};
      btc=pos.btc;
      usdc=pos.usdc;
    }
  }
  const feeValue=fees.btc*p+fees.usdc;
  const equity=btc*p+usdc+feeValue;
  const hold=initial.btc*p+initial.usdc;
  const row={at:market.timestamp,block:market.block,decision,price:p,mode:pos.mode,earned,cost,
    fees:feeValue,costs,il:realizedIL+legIL,equity,hold,versus:equity-hold,pnl:equity-capital,forecast};
  if (!Object.values(row).every(v=>typeof v!=='number'||Number.isFinite(v))) throw Error('Invalid paper valuation');
  return {initial,market,position:pos,fees,costs,realizedIL,history:[row,...(previous?.history??[])]};
}
