// Backtest rotacji zakresu na historycznych świecach (cena = USDC za 1 BTC). Tylko symulacja, bez sieci i bez transakcji.
// Parametry: patience = ile świec z rzędu poza zakresem czekamy przed przestawieniem; emissionApr ≠ null włącza wariant zastakowany.
// Wariant "opłaty": pozycja niezastakowana zarabia opłaty z handlu proporcjonalnie do udziału w płynności puli.
// Założenia (jawne, do zmiany w parametrach): płynność puli ≈ pozycja o wartości `tvl` w zakresie ±poolHalfWidth;
// opłaty naliczane tylko, gdy cena zamknięcia świecy leży w naszym zakresie; koszt przestawienia jak w paper.mjs.

function amounts(L, p, pa, pb) {
  const sp = Math.sqrt(p), sa = Math.sqrt(pa), sb = Math.sqrt(pb);
  if (p <= pa) return { btc: L * (1 / sa - 1 / sb), usdc: 0 };
  if (p >= pb) return { btc: 0, usdc: L * (sb - sa) };
  return { btc: L * (1 / sp - 1 / sb), usdc: L * (sp - sa) };
}
const worth = (L, p, pa, pb) => { const a = amounts(L, p, pa, pb); return a.btc * p + a.usdc; };
const liquidityFor = (value, p, pa, pb) => value / worth(1, p, pa, pb);
const range = (p, w) => (w === null ? [1e-6, 1e12] : [p * (1 - w), p * (1 + w)]);

export function runBacktest(candles, { halfWidth = 0.05, capital = 10000, feeRate = 0.0005, tvl = 1.3e6, poolHalfWidth = 0.05, moveFixed = 0.25, moveVar = 0.0005, patience = 0, emissionApr = null } = {}) {
  const p0 = candles[0].close;
  const hold = p => (capital / 2 / p0) * p + capital / 2;
  const poolL = (() => { const [a, b] = range(p0, poolHalfWidth); return liquidityFor(tvl, p0, a, b); })();
  let [pa, pb] = range(p0, halfWidth);
  let L = liquidityFor(capital, p0, pa, pb);
  let fees = 0, emissions = 0, costs = 0, rebalances = 0, inRange = 0, outside = 0;
  let last = p0;
  for (let i = 1; i < candles.length; i++) {
    const { close: p, volume, t } = candles[i];
    last = p;
    if (p >= pa && p <= pb) {
      inRange++;
      outside = 0;
      // Zastakowana pozycja zarabia AERO zamiast opłat (emissionApr = roczna stopa na wartość pozycji); niezastakowana zarabia opłaty.
      if (emissionApr === null) fees += volume * feeRate * (L / (L + poolL));
      else emissions += worth(L, p, pa, pb) * emissionApr * ((t - candles[i - 1].t) / 31536000);
    } else if (halfWidth !== null && ++outside > patience) {
      outside = 0;
      const value = worth(L, p, pa, pb);
      const cost = moveFixed + value * moveVar;
      costs += cost;
      rebalances++;
      [pa, pb] = range(p, halfWidth);
      L = liquidityFor(value - cost, p, pa, pb);
    }
  }
  const position = worth(L, last, pa, pb);
  const equity = position + fees + emissions;
  return { equity, hold: hold(last), versus: equity - hold(last), fees, emissions, costs, rebalances, inRangeShare: inRange / (candles.length - 1) };
}

export function parseCsv(text) {
  return text.trim().split('\n').map(line => { const [t, close, volume] = line.split(',').map(Number); return { t, close, volume }; });
}
