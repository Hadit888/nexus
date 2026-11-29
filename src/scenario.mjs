export function liquidityScenario(pool, rewardChange) {
  if (pool.rewards === null || pool.rewards < 0 || !Number.isFinite(rewardChange) || rewardChange < -100 || rewardChange > 100) return null;
  return pool.rewards * (1 + rewardChange / 100);
}

export function impermanentLoss(classification, priceRatio) {
  if (classification !== 'volatile' || !Number.isFinite(priceRatio) || priceRatio <= 0) return null;
  return (2 * Math.sqrt(priceRatio) / (1 + priceRatio) - 1) * 100;
}
