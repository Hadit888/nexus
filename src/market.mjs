const projects = new Map([
  ['aerodrome-v1', 'Aerodrome V1'],
  ['aerodrome-slipstream', 'Aerodrome Slipstream'],
  ['aerodrome', 'Aerodrome · typ do weryfikacji'],
  ['demo-aerodrome', 'Aerodrome · symulacja'],
]);

const numberOrNull = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

/**
 * Normalizes a DefiLlama-compatible snapshot. Missing values stay unknown.
 * Provider pool IDs identify provider records, not verified contract addresses.
 */
export function readSnapshot(snapshot, { demo = false } = {}) {
  if (!Array.isArray(snapshot?.data)) throw new Error('Oczekiwano obiektu z listą data.');
  const ids = new Set();
  const pools = [];
  for (const item of snapshot.data) {
    if (item?.chain !== 'Base' || !projects.has(item.project)) continue;
    if ((item.project === 'demo-aerodrome') !== demo) continue;
    const id = typeof item.pool === 'string' ? item.pool.trim() : '';
    const symbol = typeof item.symbol === 'string' ? item.symbol.trim() : '';
    if (!id || !symbol || ids.has(id)) throw new Error('Brak ID, symbolu lub nieunikalne ID puli.');
    ids.add(id);
    const tvl = numberOrNull(item.tvlUsd);
    pools.push({
      id, symbol, strategy: projects.get(item.project),
      tvl: tvl !== null && tvl >= 0 ? tvl : null,
      total: numberOrNull(item.apy),
      base: numberOrNull(item.apyBase),
      rewards: numberOrNull(item.apyReward),
      classification: item.project === 'aerodrome-slipstream' ? 'concentrated' : item.project === 'aerodrome-v1' ? 'classic' : 'unknown',
    });
  }
  if (!pools.length) throw new Error('Brak rozpoznanych pul Aerodrome na Base w tym pliku.');
  return pools;
}

export function signals(pool) {
  const result = [];
  if ([pool.tvl, pool.total, pool.base, pool.rewards].includes(null)) result.push('Niepełne dane');
  if (pool.tvl !== null && pool.tvl < 250000) result.push('TVL poniżej 250 tys. USD');
  const { base, rewards } = pool;
  if (base >= 0 && base !== null && rewards !== null && rewards > 0 && rewards / (base + rewards) >= 0.5) {
    result.push('Nagrody to co najmniej 50% raportowanych składowych');
  }
  if (pool.classification === 'concentrated') result.push('Wynik zależy od zakresu ceny');
  if (pool.classification === 'unknown') result.push('Typ puli do weryfikacji');
  return result;
}
