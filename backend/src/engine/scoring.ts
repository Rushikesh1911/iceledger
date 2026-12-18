import {
  type FactorContribution,
  type PriorityWeights,
  type VillageInput,
  CROP_STAGE_SCORES,
  URGENCY_SCORES,
} from './types.js';

export interface VillagePriorityResult {
  score: number;
  breakdown: FactorContribution[];
  topFactors: FactorContribution[];
}

export function computePriorityScores(
  villages: VillageInput[],
  weights: PriorityWeights
): Record<string, VillagePriorityResult> {
  const maxEntitlement = villages.reduce(
    (max, v) => Math.max(max, Math.min(v.entitlement, v.requested)),
    0
  );
  const maxArea = villages.reduce((max, v) => Math.max(max, v.areaHa), 0);

  const output: Record<string, VillagePriorityResult> = {};

  for (const v of villages) {
    const effectiveEnt = Math.min(v.entitlement, v.requested);
    const entScore = maxEntitlement > 0 ? effectiveEnt / maxEntitlement : 0;
    const cropScore = CROP_STAGE_SCORES[v.cropStage];
    const urgencyScore = URGENCY_SCORES[v.urgency];
    const areaScore = maxArea > 0 ? v.areaHa / maxArea : 0;
    const fairnessScore = Math.max(0, Math.min(1, 1 - v.previousFulfilment));

    const breakdown: FactorContribution[] = [
      {
        factor: 'entitlement',
        label: 'entitlement',
        rawScore: entScore,
        weight: weights.entitlement,
        contribution: weights.entitlement * entScore,
        detail: `${effectiveEnt.toLocaleString('en-US')} L`,
      },
      {
        factor: 'cropStage',
        label: 'crop stage',
        rawScore: cropScore,
        weight: weights.cropStage,
        contribution: weights.cropStage * cropScore,
        detail: v.cropStage,
      },
      {
        factor: 'urgency',
        label: 'urgency',
        rawScore: urgencyScore,
        weight: weights.urgency,
        contribution: weights.urgency * urgencyScore,
        detail: v.urgency,
      },
      {
        factor: 'area',
        label: 'cultivated area',
        rawScore: areaScore,
        weight: weights.area,
        contribution: weights.area * areaScore,
        detail: `${v.areaHa} ha`,
      },
      {
        factor: 'fairness',
        label: 'past fairness',
        rawScore: fairnessScore,
        weight: weights.fairness,
        contribution: weights.fairness * fairnessScore,
        detail: `${Math.round(v.previousFulfilment * 100)}% prior`,
      },
    ];

    const score = breakdown.reduce((sum, f) => sum + f.contribution, 0);

    const topFactors = [...breakdown]
      .sort((a, b) => {
        const diff = b.contribution - a.contribution;
        if (Math.abs(diff) > 1e-12) return diff;
        return a.factor.localeCompare(b.factor);
      })
      .slice(0, 2);

    output[v.id] = {
      score: Math.max(0, Math.min(1, score)),
      breakdown,
      topFactors,
    };
  }

  return output;
}
