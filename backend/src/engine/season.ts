import { allocate } from './policies.js';
import type {
  AllocationConfig,
  AllocationWarning,
  EngineResult,
  PolicyType,
  PolicyViolation,
  VillageInput,
} from './types.js';

/**
 * Simulated weekly spring melt-water release schedule (litres).
 * Sums to 100,000 L. This is a simulated melt curve — NOT a weather forecast.
 */
export const DEFAULT_SEASON_TRANCHES: readonly number[] = [
  6000, 9000, 14000, 18000, 18000, 15000, 12000, 8000,
];

export interface SeasonPlanInput {
  reservoirId: string;
  policy: PolicyType;
  weeklyTranches: number[];
  villages: VillageInput[];
  config?: AllocationConfig;
  weekOverrides?: Record<number, number>; // 0-based weekIndex -> actual litres
}

export interface SeasonWeekResult {
  weekIndex: number; // 0-based
  weekNumber: number; // 1-based for display
  weekLabel: string;
  plannedTranche: number;
  effectiveTranche: number;
  isOverridden: boolean;
  shortageMode: boolean;
  totalAllocated: number;
  totalUnallocated: number;
  allocations: Record<string, number>;
  cumulative: Record<string, number>;
  cumulativePercent: Record<string, number>;
  violations: PolicyViolation[];
  warnings: AllocationWarning[];
}

export interface SeasonVillageSummary {
  villageId: string;
  villageName: string;
  crop: string;
  urgency: VillageInput['urgency'];
  cropStage: VillageInput['cropStage'];
  requested: number;
  minimum: number;
  entitlement: number;
  effectiveEntitlement: number;
  originalFloor: number;
  cumulativeAllocated: number;
  unmet: number;
  percentFulfilled: number;
  entitlementMet: boolean;
  belowMinimum: boolean;
  floorMet: boolean;
}

export interface SeasonEndMetrics {
  floorsMet: number;
  totalVillages: number;
  starvedCount: number;
  entitlementViolationsCount: number;
  belowMinimumCount: number;
}

export interface SeasonPlanResult {
  policy: PolicyType;
  reservoirId: string;
  entitlementsAreHard: boolean;
  isSimulatedMeltCurve: true;
  meltCurveNote: string;
  replannedFromWeek: number | null; // 1-based week number if any override applied
  appliedOverrides: Record<number, number>;
  weeks: SeasonWeekResult[];
  perVillage: SeasonVillageSummary[];
  violations: PolicyViolation[];
  metrics: SeasonEndMetrics;
  totals: {
    totalTranches: number;
    totalPlannedTranches: number;
    totalRequested: number;
    totalAllocated: number;
    totalUnmet: number;
    unallocatedWater: number;
    totalOriginalFloors: number;
  };
}

export function planSeason(input: SeasonPlanInput): EngineResult<SeasonPlanResult> {
  if (!Array.isArray(input.weeklyTranches) || input.weeklyTranches.length === 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_NUMBER',
        message: 'weeklyTranches must be a non-empty array of non-negative integer litres.',
        field: 'weeklyTranches',
      },
    };
  }

  for (let i = 0; i < input.weeklyTranches.length; i++) {
    const t = input.weeklyTranches[i];
    if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || !Number.isInteger(t)) {
      return {
        ok: false,
        error: {
          code: 'NON_INTEGER',
          message: `Week ${i + 1} tranche must be a non-negative integer (received ${String(t)}).`,
          field: `weeklyTranches[${i}]`,
        },
      };
    }
  }

  const overrides = input.weekOverrides ?? {};
  const appliedOverrides: Record<number, number> = {};
  let minOverrideIdx: number | null = null;

  for (const [k, rawVal] of Object.entries(overrides)) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || idx < 0 || idx >= input.weeklyTranches.length) {
      return {
        ok: false,
        error: {
          code: 'INVALID_NUMBER',
          message: `Override week index "${k}" is out of bounds.`,
          field: 'weekOverrides',
        },
      };
    }
    if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal < 0 || !Number.isInteger(rawVal)) {
      return {
        ok: false,
        error: {
          code: 'NON_INTEGER',
          message: `Override for week ${idx + 1} must be a non-negative integer.`,
          field: `weekOverrides.${idx}`,
        },
      };
    }
    appliedOverrides[idx] = rawVal;
    if (minOverrideIdx === null || idx < minOverrideIdx) {
      minOverrideIdx = idx;
    }
  }

  const entitlementsAreHard =
    typeof input.config?.entitlementsAreHard === 'boolean'
      ? input.config.entitlementsAreHard
      : true;

  const orderedVillages = [...input.villages].sort((a, b) => a.id.localeCompare(b.id));
  const cum: Record<string, number> = {};
  for (const v of orderedVillages) {
    cum[v.id] = 0;
  }

  const weeks: SeasonWeekResult[] = [];
  let totalTranches = 0;
  let totalPlannedTranches = 0;

  for (let w = 0; w < input.weeklyTranches.length; w++) {
    const plannedTranche = input.weeklyTranches[w]!;
    const isOverridden = Object.prototype.hasOwnProperty.call(appliedOverrides, w);
    const effectiveTranche = isOverridden ? appliedOverrides[w]! : plannedTranche;
    totalPlannedTranches += plannedTranche;
    totalTranches += effectiveTranche;

    const adjustedVillages: VillageInput[] = orderedVillages.map((v) => {
      const c = cum[v.id] ?? 0;
      const reqPrime = Math.max(0, v.requested - c);
      const minPrime = Math.max(0, v.minimum - c);
      const entPrime = Math.max(0, v.entitlement - c);
      const prevPrime = v.requested > 0 ? Math.min(1, c / v.requested) : 1;
      return {
        ...v,
        requested: reqPrime,
        minimum: Math.min(reqPrime, minPrime),
        entitlement: entPrime,
        previousFulfilment: prevPrime,
      };
    });

    const weekRes = allocate({
      reservoirId: input.reservoirId,
      availableWater: effectiveTranche,
      villages: adjustedVillages,
      policy: input.policy,
      config: input.config,
    });

    if (!weekRes.ok) {
      return weekRes;
    }

    const allocations: Record<string, number> = {};
    const cumulativeSnapshot: Record<string, number> = {};
    const cumulativePercent: Record<string, number> = {};

    for (const r of weekRes.value.results) {
      const orig = orderedVillages.find((v) => v.id === r.villageId)!;
      const nextCum = Math.min(orig.requested, (cum[r.villageId] ?? 0) + r.allocated);
      cum[r.villageId] = nextCum;
      allocations[r.villageId] = r.allocated;
      cumulativeSnapshot[r.villageId] = nextCum;
      cumulativePercent[r.villageId] =
        orig.requested > 0 ? Math.round((nextCum / orig.requested) * 1000) / 10 : 100;
    }

    weeks.push({
      weekIndex: w,
      weekNumber: w + 1,
      weekLabel: `Week ${w + 1}`,
      plannedTranche,
      effectiveTranche,
      isOverridden,
      shortageMode: weekRes.value.shortageMode,
      totalAllocated: weekRes.value.totals.totalAllocated,
      totalUnallocated: weekRes.value.totals.unallocatedWater,
      allocations,
      cumulative: cumulativeSnapshot,
      cumulativePercent,
      violations: weekRes.value.violations,
      warnings: weekRes.value.warnings,
    });
  }

  // Season-end summary against ORIGINAL village floors & entitlements
  const perVillage: SeasonVillageSummary[] = orderedVillages.map((v) => {
    const cumulativeAllocated = cum[v.id] ?? 0;
    const effectiveEntitlement = Math.min(v.entitlement, v.requested);
    const originalFloor = entitlementsAreHard
      ? Math.min(v.requested, Math.max(v.minimum, effectiveEntitlement))
      : Math.min(v.requested, v.minimum);
    const unmet = Math.max(0, v.requested - cumulativeAllocated);
    const percentFulfilled =
      v.requested > 0 ? Math.round((cumulativeAllocated / v.requested) * 1000) / 10 : 100;
    const entitlementMet =
      effectiveEntitlement === 0 || cumulativeAllocated >= effectiveEntitlement;
    const belowMinimum = cumulativeAllocated < v.minimum;
    const floorMet = cumulativeAllocated >= originalFloor;

    return {
      villageId: v.id,
      villageName: v.name,
      crop: v.crop,
      urgency: v.urgency,
      cropStage: v.cropStage,
      requested: v.requested,
      minimum: v.minimum,
      entitlement: v.entitlement,
      effectiveEntitlement,
      originalFloor,
      cumulativeAllocated,
      unmet,
      percentFulfilled,
      entitlementMet,
      belowMinimum,
      floorMet,
    };
  });

  const seasonViolations: PolicyViolation[] = [];
  for (const pv of perVillage) {
    if (pv.belowMinimum) {
      seasonViolations.push({
        type: 'BELOW_MINIMUM',
        villageId: pv.villageId,
        villageName: pv.villageName,
        required: pv.minimum,
        allocated: pv.cumulativeAllocated,
        shortfall: pv.minimum - pv.cumulativeAllocated,
        reason: 'Cumulative season allocation finished below the village minimum.',
      });
    }
    if (pv.effectiveEntitlement > 0 && !pv.entitlementMet) {
      seasonViolations.push({
        type: 'ENTITLEMENT_SHORTFALL',
        villageId: pv.villageId,
        villageName: pv.villageName,
        required: pv.effectiveEntitlement,
        allocated: pv.cumulativeAllocated,
        shortfall: pv.effectiveEntitlement - pv.cumulativeAllocated,
        reason: entitlementsAreHard
          ? 'Cumulative season allocation finished below historical entitlement.'
          : 'Entitlements were configured as soft scoring factors (not hard floors).',
      });
    }
  }

  const totalRequested = perVillage.reduce((s, v) => s + v.requested, 0);
  const totalAllocated = perVillage.reduce((s, v) => s + v.cumulativeAllocated, 0);
  const totalOriginalFloors = perVillage.reduce((s, v) => s + v.originalFloor, 0);

  return {
    ok: true,
    value: {
      policy: input.policy,
      reservoirId: input.reservoirId,
      entitlementsAreHard,
      isSimulatedMeltCurve: true,
      meltCurveNote: 'Simulated melt curve, not a weather forecast.',
      replannedFromWeek: minOverrideIdx !== null ? minOverrideIdx + 1 : null,
      appliedOverrides,
      weeks,
      perVillage,
      violations: seasonViolations,
      metrics: {
        floorsMet: perVillage.filter((v) => v.floorMet).length,
        totalVillages: perVillage.length,
        starvedCount: perVillage.filter((v) => v.cumulativeAllocated === 0).length,
        entitlementViolationsCount: perVillage.filter(
          (v) => v.effectiveEntitlement > 0 && !v.entitlementMet
        ).length,
        belowMinimumCount: perVillage.filter((v) => v.belowMinimum).length,
      },
      totals: {
        totalTranches,
        totalPlannedTranches,
        totalRequested,
        totalAllocated,
        totalUnmet: Math.max(0, totalRequested - totalAllocated),
        unallocatedWater: Math.max(0, totalTranches - totalAllocated),
        totalOriginalFloors,
      },
    },
  };
}
