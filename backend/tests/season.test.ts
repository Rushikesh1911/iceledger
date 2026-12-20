import { describe, expect, it } from 'vitest';
import { DEFAULT_SEASON_TRANCHES, planSeason } from '../src/engine/index.js';
import { buildSeedRequests, requestsToVillageInputs, SEED_RESERVOIR_ID } from '../src/db/seed.js';
import { MemoryRepository } from '../src/db/store.js';
import { handleApiRequest } from '../src/handlers/service.js';

describe('Season Plan (Tier 2)', () => {
  const villages = requestsToVillageInputs(buildSeedRequests());

  it('enforces cumulative <= request and total allocated <= sum(tranches) for all policies', () => {
    for (const policy of ['fcfs', 'equal', 'iceledger'] as const) {
      const res = planSeason({
        reservoirId: SEED_RESERVOIR_ID,
        policy,
        weeklyTranches: [...DEFAULT_SEASON_TRANCHES],
        villages,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) continue;

      const sumTranches = DEFAULT_SEASON_TRANCHES.reduce((s, x) => s + x, 0);
      expect(sumTranches).toBe(100000);
      expect(res.value.totals.totalTranches).toBe(100000);
      expect(res.value.totals.totalAllocated).toBeLessThanOrEqual(sumTranches);
      expect(res.value.totals.totalAllocated).toBe(100000);

      for (const pv of res.value.perVillage) {
        expect(pv.cumulativeAllocated).toBeLessThanOrEqual(pv.requested);
        expect(pv.cumulativeAllocated).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('is strictly deterministic (same input twice => deep equal)', () => {
    const a = planSeason({
      reservoirId: SEED_RESERVOIR_ID,
      policy: 'iceledger',
      weeklyTranches: [...DEFAULT_SEASON_TRANCHES],
      villages,
    });
    const b = planSeason({
      reservoirId: SEED_RESERVOIR_ID,
      policy: 'iceledger',
      weeklyTranches: [...DEFAULT_SEASON_TRANCHES],
      villages,
    });
    expect(a).toEqual(b);
  });

  it('handles a zero-litre week cleanly without errors or NaN', () => {
    const res = planSeason({
      reservoirId: SEED_RESERVOIR_ID,
      policy: 'iceledger',
      weeklyTranches: [0, 20000, 0, 30000, 50000],
      villages,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.weeks[0]?.totalAllocated).toBe(0);
    expect(res.value.weeks[0]?.shortageMode).toBe(true);
    expect(res.value.totals.totalAllocated).toBe(100000);
  });

  it('meets all original floors at season end under IceLedger when sum(tranches) >= sum(floors)', () => {
    const res = planSeason({
      reservoirId: SEED_RESERVOIR_ID,
      policy: 'iceledger',
      weeklyTranches: [...DEFAULT_SEASON_TRANCHES],
      villages,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.totals.totalTranches).toBeGreaterThanOrEqual(
      res.value.totals.totalOriginalFloors
    );
    expect(res.value.metrics.floorsMet).toBe(5);
    expect(res.value.metrics.entitlementViolationsCount).toBe(0);
    expect(res.value.metrics.belowMinimumCount).toBe(0);
    expect(res.value.metrics.starvedCount).toBe(0);
  });

  it('FCFS leaves D and E with 0 L after week 1 (and at season end)', () => {
    const res = planSeason({
      reservoirId: SEED_RESERVOIR_ID,
      policy: 'fcfs',
      weeklyTranches: [...DEFAULT_SEASON_TRANCHES],
      villages,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.weeks[0]?.cumulative.D).toBe(0);
    expect(res.value.weeks[0]?.cumulative.E).toBe(0);
    expect(res.value.perVillage.find((v) => v.villageId === 'D')?.cumulativeAllocated).toBe(0);
    expect(res.value.perVillage.find((v) => v.villageId === 'E')?.cumulativeAllocated).toBe(0);
  });

  it('weekOverrides re-plans the overridden week and preserves later planned tranches', () => {
    const res = planSeason({
      reservoirId: SEED_RESERVOIR_ID,
      policy: 'iceledger',
      weeklyTranches: [...DEFAULT_SEASON_TRANCHES],
      villages,
      weekOverrides: { 1: 4000 }, // week 2 planned 9000 -> actual 4000 (-5000)
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.replannedFromWeek).toBe(2);
    expect(res.value.weeks[1]?.isOverridden).toBe(true);
    expect(res.value.weeks[1]?.effectiveTranche).toBe(4000);
    expect(res.value.weeks[2]?.isOverridden).toBe(false);
    expect(res.value.weeks[2]?.effectiveTranche).toBe(DEFAULT_SEASON_TRANCHES[2]);
    expect(res.value.totals.totalTranches).toBe(95000);
  });

  it('POST /season endpoint validates input and returns plan + FCFS/IceLedger comparisons', async () => {
    const repo = new MemoryRepository(true);
    const bad = await handleApiRequest({
      method: 'POST',
      path: '/season',
      rawBody: JSON.stringify({ tranches: [-100] }),
      repo,
    });
    expect(bad.statusCode).toBe(400);

    const ok = await handleApiRequest({
      method: 'POST',
      path: '/season',
      rawBody: JSON.stringify({ policy: 'iceledger', weekOverrides: { '2': 10000 } }),
      repo,
    });
    expect(ok.statusCode).toBe(200);
    const plan = ok.body.plan as { replannedFromWeek: number; weeks: unknown[] };
    expect(plan.replannedFromWeek).toBe(3);
    expect(plan.weeks.length).toBe(8);
    expect(ok.body.fcfsComparison).toBeTruthy();
    expect(ok.body.iceledgerComparison).toBeTruthy();
  });
});
