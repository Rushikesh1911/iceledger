import type { FairnessMetrics, VillageAllocationResult } from './types.js';

export function computeFairnessMetrics(
  results: VillageAllocationResult[],
  totalRequested: number,
  totalAllocated: number
): FairnessMetrics {
  const demandSatisfactionRate =
    totalRequested > 0 ? totalAllocated / totalRequested : 1;

  const active = results.filter((r) => r.requested > 0);
  const ratios = active.map((r) => r.allocated / r.requested);

  const minFulfilmentRatio = ratios.length > 0 ? Math.min(...ratios) : 1;

  let fulfilmentStdDev = 0;
  if (ratios.length > 0) {
    const mean = ratios.reduce((s, x) => s + x, 0) / ratios.length;
    const variance =
      ratios.reduce((s, x) => s + (x - mean) * (x - mean), 0) / ratios.length;
    fulfilmentStdDev = Math.sqrt(variance);
  }

  const entitlementViolationsCount = results.filter(
    (r) => r.effectiveEntitlement > 0 && !r.entitlementMet
  ).length;

  const belowMinimumCount = results.filter((r) => r.belowMinimum).length;

  const floorsMet = results.filter((r) => r.allocated >= r.floor).length;
  const starvedCount = results.filter((r) => r.allocated === 0).length;

  return {
    demandSatisfactionRate,
    minFulfilmentRatio,
    fulfilmentStdDev,
    entitlementViolationsCount,
    belowMinimumCount,
    floorsMet,
    starvedCount,
  };
}
