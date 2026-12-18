import { describe, expect, it } from 'vitest';
import {
  allocate,
  comparePolicies,
  distributeWithCaps,
  DEFAULT_WEIGHTS,
  type AllocationInput,
  type CropStage,
  type PolicyType,
  type UrgencyLevel,
  type VillageInput,
} from '../src/engine/index.js';

const SEED_RESERVOIR_ID = 'ladakh-demo-01';
const SEED_AVAILABLE = 100000;

function seedVillages(): VillageInput[] {
  return [
    {
      id: 'A',
      name: 'Village A',
      crop: 'Barley',
      cropStage: 'Flowering',
      areaHa: 12,
      urgency: 'High',
      requested: 35000,
      minimum: 15000,
      entitlement: 0,
      previousFulfilment: 0.7,
      submittedAt: '2026-03-01T08:00:00Z',
    },
    {
      id: 'B',
      name: 'Village B',
      crop: 'Vegetables',
      cropStage: 'Vegetative',
      areaHa: 18,
      urgency: 'High',
      requested: 40000,
      minimum: 20000,
      entitlement: 24000,
      previousFulfilment: 0.6,
      submittedAt: '2026-03-01T09:00:00Z',
    },
    {
      id: 'C',
      name: 'Village C',
      crop: 'Barley',
      cropStage: 'Vegetative',
      areaHa: 9,
      urgency: 'Medium',
      requested: 25000,
      minimum: 10000,
      entitlement: 0,
      previousFulfilment: 0.8,
      submittedAt: '2026-03-01T10:00:00Z',
    },
    {
      id: 'D',
      name: 'Village D',
      crop: 'Peas',
      cropStage: 'Flowering',
      areaHa: 7,
      urgency: 'Critical',
      requested: 30000,
      minimum: 12000,
      entitlement: 0,
      previousFulfilment: 0.5,
      submittedAt: '2026-03-01T11:00:00Z',
    },
    {
      id: 'E',
      name: 'Village E',
      crop: 'Vegetables',
      cropStage: 'Establishment',
      areaHa: 10,
      urgency: 'Medium',
      requested: 30000,
      minimum: 10000,
      entitlement: 22000,
      previousFulfilment: 0.55,
      submittedAt: '2026-03-01T12:00:00Z',
    },
  ];
}

function assertInvariants(input: AllocationInput, res: ReturnType<typeof allocate>) {
  expect(res.ok).toBe(true);
  if (!res.ok) return;
  const val = res.value;
  let sum = 0;
  for (const r of val.results) {
    expect(Number.isInteger(r.allocated)).toBe(true);
    expect(r.allocated).toBeGreaterThanOrEqual(0);
    expect(r.allocated).toBeLessThanOrEqual(r.requested);
    expect(r.unmet).toBe(r.requested - r.allocated);
    sum += r.allocated;
  }
  expect(sum).toBeLessThanOrEqual(input.availableWater);
  expect(val.totals.totalAllocated).toBe(sum);
  const totalReq = input.villages.reduce((s, v) => s + v.requested, 0);
  expect(val.totals.totalRequested).toBe(totalReq);
  expect(sum).toBe(Math.min(input.availableWater, totalReq));
  expect(val.totals.unallocatedWater).toBe(input.availableWater - sum);
}

// Seeded PRNG (mulberry32) for reproducible fuzz tests
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('IceLedger Allocation Engine', () => {
  it('1. supply > demand: everyone gets full request, leftover unallocated', () => {
    const villages = seedVillages();
    for (const policy of ['fcfs', 'equal', 'iceledger'] as PolicyType[]) {
      const input: AllocationInput = {
        reservoirId: SEED_RESERVOIR_ID,
        availableWater: 200000,
        villages,
        policy,
      };
      const res = allocate(input);
      assertInvariants(input, res);
      if (!res.ok) continue;
      expect(res.value.totals.totalAllocated).toBe(160000);
      expect(res.value.totals.unallocatedWater).toBe(40000);
      expect(res.value.totals.totalUnmet).toBe(0);
      for (const r of res.value.results) {
        expect(r.allocated).toBe(r.requested);
      }
    }
  });

  it('2. supply < demand: distributes all available water without exceeding requests', () => {
    const villages = seedVillages();
    for (const policy of ['fcfs', 'equal', 'iceledger'] as PolicyType[]) {
      const input: AllocationInput = {
        reservoirId: SEED_RESERVOIR_ID,
        availableWater: 100000,
        villages,
        policy,
      };
      const res = allocate(input);
      assertInvariants(input, res);
      if (!res.ok) continue;
      expect(res.value.totals.totalAllocated).toBe(100000);
      expect(res.value.totals.shortageAmount).toBe(60000);
      expect(res.value.totals.totalUnmet).toBe(60000);
    }
  });

  it('3. supply = demand: exact full satisfaction with zero unallocated', () => {
    const villages = seedVillages();
    for (const policy of ['fcfs', 'equal', 'iceledger'] as PolicyType[]) {
      const input: AllocationInput = {
        reservoirId: SEED_RESERVOIR_ID,
        availableWater: 160000,
        villages,
        policy,
      };
      const res = allocate(input);
      assertInvariants(input, res);
      if (!res.ok) continue;
      expect(res.value.totals.totalAllocated).toBe(160000);
      expect(res.value.totals.unallocatedWater).toBe(0);
      expect(res.value.totals.totalUnmet).toBe(0);
    }
  });

  it('4. one zero-demand village receives 0 L and does not distort others', () => {
    const villages = seedVillages();
    villages[2] = { ...villages[2]!, requested: 0, minimum: 0, entitlement: 0 };
    for (const policy of ['fcfs', 'equal', 'iceledger'] as PolicyType[]) {
      const input: AllocationInput = {
        reservoirId: SEED_RESERVOIR_ID,
        availableWater: 100000,
        villages,
        policy,
      };
      const res = allocate(input);
      assertInvariants(input, res);
      if (!res.ok) continue;
      const c = res.value.results.find((r) => r.villageId === 'C')!;
      expect(c.allocated).toBe(0);
      expect(c.belowMinimum).toBe(false);
    }
  });

  it('5. all zero demand returns 0 for everyone without NaN or division by zero', () => {
    const villages = seedVillages().map((v) => ({
      ...v,
      requested: 0,
      minimum: 0,
      entitlement: 0,
    }));
    for (const policy of ['fcfs', 'equal', 'iceledger'] as PolicyType[]) {
      const input: AllocationInput = {
        reservoirId: SEED_RESERVOIR_ID,
        availableWater: 50000,
        villages,
        policy,
      };
      const res = allocate(input);
      assertInvariants(input, res);
      if (!res.ok) continue;
      expect(res.value.totals.totalAllocated).toBe(0);
      expect(res.value.warnings.some((w) => w.code === 'ZERO_TOTAL_DEMAND')).toBe(true);
      expect(Number.isFinite(res.value.metrics.demandSatisfactionRate)).toBe(true);
      expect(Number.isFinite(res.value.metrics.fulfilmentStdDev)).toBe(true);
    }
  });

  it('6. one critical-urgency village gets higher priority score and more water than identical low-urgency peer', () => {
    const villages: VillageInput[] = [
      {
        id: 'V1',
        name: 'V1',
        crop: 'Peas',
        cropStage: 'Vegetative',
        areaHa: 10,
        urgency: 'Low',
        requested: 20000,
        minimum: 0,
        entitlement: 0,
        previousFulfilment: 0.5,
        submittedAt: '2026-03-01T08:00:00Z',
      },
      {
        id: 'V2',
        name: 'V2',
        crop: 'Peas',
        cropStage: 'Vegetative',
        areaHa: 10,
        urgency: 'Critical',
        requested: 20000,
        minimum: 0,
        entitlement: 0,
        previousFulfilment: 0.5,
        submittedAt: '2026-03-01T09:00:00Z',
      },
    ];
    const res = allocate({
      reservoirId: 'test',
      availableWater: 20000,
      villages,
      policy: 'iceledger',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const v1 = res.value.results.find((r) => r.villageId === 'V1')!;
    const v2 = res.value.results.find((r) => r.villageId === 'V2')!;
    expect(v2.priorityScore!).toBeGreaterThan(v1.priorityScore!);
    expect(v2.allocated).toBeGreaterThan(v1.allocated);
  });

  it('7. two equal-priority villages get equal (+/- 1 L) allocations', () => {
    const villages: VillageInput[] = [
      {
        id: 'V1',
        name: 'V1',
        crop: 'Barley',
        cropStage: 'Vegetative',
        areaHa: 10,
        urgency: 'High',
        requested: 20000,
        minimum: 0,
        entitlement: 0,
        previousFulfilment: 0.5,
        submittedAt: '2026-03-01T08:00:00Z',
      },
      {
        id: 'V2',
        name: 'V2',
        crop: 'Barley',
        cropStage: 'Vegetative',
        areaHa: 10,
        urgency: 'High',
        requested: 20000,
        minimum: 0,
        entitlement: 0,
        previousFulfilment: 0.5,
        submittedAt: '2026-03-01T09:00:00Z',
      },
    ];
    const res = allocate({
      reservoirId: 'test',
      availableWater: 15001, // odd litre -> tie breaks by id asc (V1 gets +1)
      villages,
      policy: 'iceledger',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const v1 = res.value.results.find((r) => r.villageId === 'V1')!;
    const v2 = res.value.results.find((r) => r.villageId === 'V2')!;
    expect(Math.abs(v1.allocated - v2.allocated)).toBeLessThanOrEqual(1);
    expect(v1.allocated).toBe(7501);
    expect(v2.allocated).toBe(7500);
  });

  it('8. sum of minimums > supply triggers shortageMode and flags violations', () => {
    const input: AllocationInput = {
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: 40000, // floors sum to 83000, minimums sum to 67000
      villages: seedVillages(),
      policy: 'iceledger',
    };
    const res = allocate(input);
    assertInvariants(input, res);
    if (!res.ok) return;
    expect(res.value.shortageMode).toBe(true);
    expect(res.value.metrics.belowMinimumCount).toBeGreaterThan(0);
    expect(res.value.violations.some((v) => v.type === 'BELOW_MINIMUM')).toBe(true);
  });

  it('9. unsatisfiable entitlements are explicitly flagged, never silent', () => {
    const input: AllocationInput = {
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: 30000, // entitlements alone sum to 46000
      villages: seedVillages(),
      policy: 'iceledger',
    };
    const res = allocate(input);
    assertInvariants(input, res);
    if (!res.ok) return;
    expect(res.value.shortageMode).toBe(true);
    expect(res.value.metrics.entitlementViolationsCount).toBeGreaterThan(0);
    expect(res.value.violations.some((v) => v.type === 'ENTITLEMENT_SHORTFALL')).toBe(true);
    const b = res.value.results.find((r) => r.villageId === 'B')!;
    expect(b.entitlementMet).toBe(false);
    expect(b.explanation).toContain('SHORTAGE MODE');
  });

  it('9b. addendum: entitlement > request is NOT an error, caps floor and adds warning', () => {
    const villages = seedVillages();
    villages[0] = { ...villages[0]!, requested: 10000, minimum: 5000, entitlement: 25000 };
    const input: AllocationInput = {
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: 100000,
      villages,
      policy: 'iceledger',
    };
    const res = allocate(input);
    assertInvariants(input, res);
    if (!res.ok) return;
    expect(
      res.value.warnings.some(
        (w) => w.code === 'ENTITLEMENT_CAPPED_AT_REQUEST' && w.villageId === 'A'
      )
    ).toBe(true);
    const a = res.value.results.find((r) => r.villageId === 'A')!;
    expect(a.effectiveEntitlement).toBe(10000);
    expect(a.floor).toBe(10000);
  });

  it('9c. addendum: entitlementsAreHard=false uses entitlement only as scoring factor', () => {
    const villages = seedVillages();
    const res = allocate({
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: 100000,
      villages,
      policy: 'iceledger',
      config: { entitlementsAreHard: false },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Floors should now be min(request, minimum) -> 15000+20000+10000+12000+10000 = 67000
    expect(res.value.totals.totalFloors).toBe(67000);
    expect(res.value.policySnapshot.entitlementsAreHard).toBe(false);
  });

  it('10. negative, NaN, non-integer, minimum > request, empty list, bad weights are rejected', () => {
    const base = seedVillages();

    const badCases: AllocationInput[] = [
      { reservoirId: 'r', availableWater: -1, villages: base, policy: 'iceledger' },
      { reservoirId: 'r', availableWater: Number.NaN, villages: base, policy: 'iceledger' },
      { reservoirId: 'r', availableWater: 100.5, villages: base, policy: 'iceledger' },
      { reservoirId: 'r', availableWater: 1000, villages: [], policy: 'iceledger' },
      {
        reservoirId: 'r',
        availableWater: 10000,
        villages: [{ ...base[0]!, requested: -5 }],
        policy: 'iceledger',
      },
      {
        reservoirId: 'r',
        availableWater: 10000,
        villages: [{ ...base[0]!, minimum: 40000, requested: 35000 }],
        policy: 'iceledger',
      },
      {
        reservoirId: 'r',
        availableWater: 10000,
        villages: [{ ...base[0]!, requested: 100.25 }],
        policy: 'iceledger',
      },
      {
        reservoirId: 'r',
        availableWater: 10000,
        villages: base,
        policy: 'iceledger',
        config: {
          weights: { ...DEFAULT_WEIGHTS, urgency: 0.9 },
        },
      },
    ];

    for (const bad of badCases) {
      const res = allocate(bad);
      expect(res.ok).toBe(false);
    }
  });

  it('11 & 12. sum <= available and allocation <= request on extreme inputs', () => {
    const input: AllocationInput = {
      reservoirId: 'r',
      availableWater: 77777,
      villages: seedVillages(),
      policy: 'iceledger',
    };
    const res = allocate(input);
    assertInvariants(input, res);
  });

  it('13. determinism: running twice yields deep-equal results regardless of input array order', () => {
    const v1 = seedVillages();
    const v2 = [...seedVillages()].reverse();
    const r1 = allocate({
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: SEED_AVAILABLE,
      villages: v1,
      policy: 'iceledger',
    });
    const r2 = allocate({
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: SEED_AVAILABLE,
      villages: v2,
      policy: 'iceledger',
    });
    expect(r1).toEqual(r2);
  });

  it('14. largest-remainder rounding never creates or loses a litre', () => {
    const split = distributeWithCaps(100, [
      { id: 'A', cap: 100, weight: 1 },
      { id: 'B', cap: 100, weight: 1 },
      { id: 'C', cap: 100, weight: 1 },
    ]);
    expect(split).toEqual({ A: 34, B: 33, C: 33 });
    expect((split.A ?? 0) + (split.B ?? 0) + (split.C ?? 0)).toBe(100);

    // Zero-weight fallback
    const zeroW = distributeWithCaps(10, [
      { id: 'A', cap: 10, weight: 0 },
      { id: 'B', cap: 10, weight: 0 },
      { id: 'C', cap: 10, weight: 0 },
    ]);
    expect((zeroW.A ?? 0) + (zeroW.B ?? 0) + (zeroW.C ?? 0)).toBe(10);
  });

  it('15. seed-data expectations across all 3 policies', () => {
    const compared = comparePolicies({
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: SEED_AVAILABLE,
      villages: seedVillages(),
    });
    expect(compared.ok).toBe(true);
    if (!compared.ok) return;

    const { fcfs, equal, iceledger } = compared.value;

    // FCFS exact
    const fcfsMap = Object.fromEntries(fcfs.results.map((r) => [r.villageId, r.allocated]));
    expect(fcfsMap).toEqual({ A: 35000, B: 40000, C: 25000, D: 0, E: 0 });
    expect(fcfs.totals.totalAllocated).toBe(100000);

    // Equal exact
    const equalMap = Object.fromEntries(equal.results.map((r) => [r.villageId, r.allocated]));
    expect(equalMap).toEqual({ A: 20000, B: 20000, C: 20000, D: 20000, E: 20000 });
    expect(equal.totals.totalAllocated).toBe(100000);

    // IceLedger invariants & addendum ballpark
    const iceMap = Object.fromEntries(iceledger.results.map((r) => [r.villageId, r.allocated]));
    expect(iceledger.totals.totalAllocated).toBe(100000);
    expect(iceledger.totals.totalFloors).toBe(83000);
    expect(iceledger.shortageMode).toBe(false);
    expect(iceledger.metrics.entitlementViolationsCount).toBe(0);
    expect(iceledger.metrics.belowMinimumCount).toBe(0);
    expect(iceMap.B).toBeGreaterThanOrEqual(24000);
    expect(iceMap.E).toBeGreaterThanOrEqual(22000);
    expect(iceMap.D).toBeGreaterThanOrEqual(12000);

    // Print actual seed values for transparency
    console.log('Seed IceLedger result:', iceMap);
  });

  it('16. property-based fuzz test: 1000 random valid inputs satisfy all invariants', () => {
    const rng = mulberry32(42);
    const stages: CropStage[] = ['Maturity', 'Establishment', 'Vegetative', 'Flowering'];
    const urgencies: UrgencyLevel[] = ['Low', 'Medium', 'High', 'Critical'];
    const policies: PolicyType[] = ['fcfs', 'equal', 'iceledger'];

    for (let i = 0; i < 1000; i++) {
      const count = 1 + Math.floor(rng() * 10);
      const villages: VillageInput[] = [];
      for (let j = 0; j < count; j++) {
        const requested = Math.floor(rng() * 50000);
        const minimum = Math.floor(rng() * (requested + 1));
        const entitlement = Math.floor(rng() * (requested * 1.15 + 1));
        villages.push({
          id: `V${j}`,
          name: `Village ${j}`,
          crop: 'Barley',
          cropStage: stages[Math.floor(rng() * stages.length)]!,
          areaHa: Math.round(rng() * 30 * 10) / 10,
          urgency: urgencies[Math.floor(rng() * urgencies.length)]!,
          requested,
          minimum,
          entitlement,
          previousFulfilment: Math.round(rng() * 100) / 100,
          submittedAt: `2026-03-01T${String(j).padStart(2, '0')}:00:00Z`,
        });
      }
      const availableWater = Math.floor(rng() * 200000);
      const policy = policies[i % policies.length]!;
      const entitlementsAreHard = rng() > 0.25;
      const input: AllocationInput = {
        reservoirId: 'fuzz',
        availableWater,
        villages,
        policy,
        config: { entitlementsAreHard },
      };
      const res = allocate(input);
      assertInvariants(input, res);
    }
  });
});
