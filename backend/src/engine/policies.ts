import { buildExplanation } from './explanations.js';
import { computeFairnessMetrics } from './metrics.js';
import { distributeWithCaps } from './rounding.js';
import { computePriorityScores } from './scoring.js';
import {
  type AllocationInput,
  type AllocationResult,
  type EngineResult,
  type PolicyViolation,
  type VillageAllocationResult,
  type VillageInput,
  CROP_STAGE_SCORES,
  URGENCY_SCORES,
} from './types.js';
import { validateAllocationInput } from './validation.js';

function cloneVillages(villages: VillageInput[]): VillageInput[] {
  return villages.map((v) => ({ ...v }));
}

function buildViolations(
  results: VillageAllocationResult[],
  shortageMode: boolean,
  policy: AllocationInput['policy'],
  entitlementsAreHard: boolean
): PolicyViolation[] {
  const violations: PolicyViolation[] = [];

  for (const r of results) {
    if (r.belowMinimum) {
      const shortfall = r.minimum - r.allocated;
      violations.push({
        type: 'BELOW_MINIMUM',
        villageId: r.villageId,
        villageName: r.villageName,
        required: r.minimum,
        allocated: r.allocated,
        shortfall,
        reason: shortageMode
          ? `Reservoir supply was below the sum of hard floors; minimum could not be fully funded.`
          : policy === 'fcfs'
            ? `First-Come-First-Served exhausted supply before meeting this village's minimum requirement.`
            : policy === 'equal'
              ? `Equal sharing does not protect minimum requirements.`
              : `Minimum requirement not fully met due to supply constraints.`,
      });
    }

    if (r.effectiveEntitlement > 0 && !r.entitlementMet) {
      const shortfall = r.effectiveEntitlement - r.allocated;
      violations.push({
        type: 'ENTITLEMENT_SHORTFALL',
        villageId: r.villageId,
        villageName: r.villageName,
        required: r.effectiveEntitlement,
        allocated: r.allocated,
        shortfall,
        reason: !entitlementsAreHard && policy === 'iceledger'
          ? `Entitlements were configured as soft scoring factors (not hard floors).`
          : shortageMode
            ? `Reservoir supply was below the sum of hard floors; entitlement was scaled down proportionally in shortage mode.`
            : policy === 'fcfs'
              ? `First-Come-First-Served exhausted supply before reaching this village's entitlement.`
              : policy === 'equal'
                ? `Equal sharing does not protect historical entitlements.`
                : `Entitlement not fully met due to supply constraints.`,
      });
    }
  }

  return violations;
}

export function allocate(input: AllocationInput): EngineResult<AllocationResult> {
  const validation = validateAllocationInput(input);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const { warnings, weights, entitlementsAreHard } = validation;
  const availableWater = input.availableWater;
  const villages = cloneVillages(input.villages);
  const totalRequested = villages.reduce((sum, v) => sum + v.requested, 0);

  // Always compute priority scores for transparency (stored on IceLedger runs)
  const priorityMap = computePriorityScores(villages, weights);

  const allocMap: Record<string, number> = {};
  const floorAllocMap: Record<string, number> = {};
  const extraAllocMap: Record<string, number> = {};
  const floorMap: Record<string, number> = {};
  const rankMap: Record<string, number> = {};

  for (const v of villages) {
    const effectiveEnt = Math.min(v.entitlement, v.requested);
    floorMap[v.id] = entitlementsAreHard
      ? Math.min(v.requested, Math.max(v.minimum, effectiveEnt))
      : Math.min(v.requested, v.minimum);
    allocMap[v.id] = 0;
    floorAllocMap[v.id] = 0;
    extraAllocMap[v.id] = 0;
  }

  const totalFloors = villages.reduce((s, v) => s + (floorMap[v.id] ?? 0), 0);
  let shortageMode = false;

  if (totalRequested <= availableWater) {
    // Enough water for everyone: give full request, leftover stays unallocated
    for (const v of villages) {
      allocMap[v.id] = v.requested;
      floorAllocMap[v.id] = Math.min(floorMap[v.id] ?? 0, v.requested);
      extraAllocMap[v.id] = v.requested - (floorAllocMap[v.id] ?? 0);
    }
    if (input.policy === 'fcfs') {
      const sorted = [...villages].sort((a, b) => {
        const cmp = a.submittedAt.localeCompare(b.submittedAt);
        return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
      });
      sorted.forEach((v, idx) => {
        rankMap[v.id] = idx + 1;
      });
    }
  } else if (input.policy === 'fcfs') {
    const sorted = [...villages].sort((a, b) => {
      const cmp = a.submittedAt.localeCompare(b.submittedAt);
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    });
    let remaining = availableWater;
    sorted.forEach((v, idx) => {
      rankMap[v.id] = idx + 1;
      const given = Math.min(v.requested, remaining);
      allocMap[v.id] = given;
      remaining -= given;
    });
  } else if (input.policy === 'equal') {
    const equalSplit = distributeWithCaps(
      availableWater,
      villages.map((v) => ({ id: v.id, cap: v.requested, weight: 1 }))
    );
    for (const v of villages) {
      allocMap[v.id] = equalSplit[v.id] ?? 0;
    }
  } else {
    // Policy C: IceLedger (two-stage, constraint-aware)
    if (totalFloors > availableWater) {
      shortageMode = true;
      const stage1 = distributeWithCaps(
        availableWater,
        villages.map((v) => {
          const floor = floorMap[v.id] ?? 0;
          const pScore = priorityMap[v.id]?.score ?? 0;
          return {
            id: v.id,
            cap: floor,
            weight: pScore * floor,
          };
        })
      );
      for (const v of villages) {
        const got = stage1[v.id] ?? 0;
        floorAllocMap[v.id] = got;
        extraAllocMap[v.id] = 0;
        allocMap[v.id] = got;
      }
    } else {
      // Stage 1: allocate every floor in full
      for (const v of villages) {
        const floor = floorMap[v.id] ?? 0;
        floorAllocMap[v.id] = floor;
      }
      const remainingAfterFloors = availableWater - totalFloors;

      // Stage 2: distribute remaining water proportionally to priorityScore_i * unmet_i
      const stage2 = distributeWithCaps(
        remainingAfterFloors,
        villages.map((v) => {
          const floor = floorMap[v.id] ?? 0;
          const unmetAfterFloor = Math.max(0, v.requested - floor);
          const pScore = priorityMap[v.id]?.score ?? 0;
          return {
            id: v.id,
            cap: unmetAfterFloor,
            weight: pScore * unmetAfterFloor,
          };
        })
      );

      for (const v of villages) {
        const extra = stage2[v.id] ?? 0;
        extraAllocMap[v.id] = extra;
        allocMap[v.id] = (floorAllocMap[v.id] ?? 0) + extra;
      }
    }
  }

  // Output villages in deterministic order (sorted by id ascending)
  const orderedVillages = [...villages].sort((a, b) => a.id.localeCompare(b.id));

  const results: VillageAllocationResult[] = orderedVillages.map((v) => {
    const allocated = allocMap[v.id] ?? 0;
    const floor = floorMap[v.id] ?? 0;
    const floorAllocated = floorAllocMap[v.id] ?? 0;
    const extraAllocated = extraAllocMap[v.id] ?? 0;
    const effectiveEntitlement = Math.min(v.entitlement, v.requested);
    const unmet = Math.max(0, v.requested - allocated);
    const percentFulfilled = v.requested > 0 ? (allocated / v.requested) * 100 : 100;
    const pInfo = priorityMap[v.id]!;
    const priorityScore = input.policy === 'iceledger' ? pInfo.score : null;
    const entitlementMet = effectiveEntitlement === 0 || allocated >= effectiveEntitlement;
    const belowMinimum = allocated < v.minimum;

    const explanation = buildExplanation({
      policy: input.policy,
      village: v,
      allocated,
      floor,
      floorAllocated,
      extraAllocated,
      effectiveEntitlement,
      entitlementsAreHard,
      shortageMode,
      priorityScore,
      topFactors: pInfo.topFactors,
      orderRank: rankMap[v.id],
    });

    return {
      villageId: v.id,
      villageName: v.name,
      crop: v.crop,
      cropStage: v.cropStage,
      areaHa: v.areaHa,
      urgency: v.urgency,
      submittedAt: v.submittedAt,
      requested: v.requested,
      minimum: v.minimum,
      entitlement: v.entitlement,
      effectiveEntitlement,
      floor,
      allocated,
      floorAllocated,
      extraAllocated,
      unmet,
      percentFulfilled,
      priorityScore,
      factorBreakdown: input.policy === 'iceledger' ? pInfo.breakdown : [],
      topFactors: input.policy === 'iceledger' ? pInfo.topFactors : [],
      entitlementMet,
      belowMinimum,
      explanation,
    };
  });

  const totalAllocated = results.reduce((sum, r) => sum + r.allocated, 0);
  const totalUnmet = results.reduce((sum, r) => sum + r.unmet, 0);
  const violations = buildViolations(
    results,
    shortageMode,
    input.policy,
    entitlementsAreHard
  );
  const metrics = computeFairnessMetrics(results, totalRequested, totalAllocated);

  return {
    ok: true,
    value: {
      policy: input.policy,
      reservoirId: input.reservoirId,
      shortageMode,
      results,
      totals: {
        availableWater,
        totalRequested,
        totalAllocated,
        unallocatedWater: Math.max(0, availableWater - totalAllocated),
        totalUnmet,
        totalFloors,
        shortageAmount: Math.max(0, totalRequested - availableWater),
      },
      violations,
      warnings,
      metrics,
      policySnapshot: {
        policy: input.policy,
        entitlementsAreHard,
        weights: { ...weights },
        cropStageScores: { ...CROP_STAGE_SCORES },
        urgencyScores: { ...URGENCY_SCORES },
      },
      inputsSnapshot: {
        availableWater,
        villages: cloneVillages(orderedVillages),
      },
    },
  };
}

export function comparePolicies(
  baseInput: Omit<AllocationInput, 'policy'>
): EngineResult<{
  fcfs: AllocationResult;
  equal: AllocationResult;
  iceledger: AllocationResult;
}> {
  const fcfs = allocate({ ...baseInput, policy: 'fcfs' });
  if (!fcfs.ok) return fcfs;

  const equal = allocate({ ...baseInput, policy: 'equal' });
  if (!equal.ok) return equal;

  const iceledger = allocate({ ...baseInput, policy: 'iceledger' });
  if (!iceledger.ok) return iceledger;

  return {
    ok: true,
    value: {
      fcfs: fcfs.value,
      equal: equal.value,
      iceledger: iceledger.value,
    },
  };
}
