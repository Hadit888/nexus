export interface Limits {
  minTvl: number; minVolume24h: number; maxRiskScore: number; maxPoolPct: number;
  maxConcentratedPct: number; maxDeployedPct: number; maxPositions: number;
  maxAgeSeconds: number; maxSlippageBps: number; maxGasUsd: number;
}
export interface Assumptions {
  days: number; feeCapture: number; gasUsd: number; slippageBps: number;
  relativePriceRatio: number; stableLossPct: number; concentratedLossPct: number;
  concentratedUptime: number;
}
