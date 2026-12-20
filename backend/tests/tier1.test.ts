import { beforeEach, describe, expect, it } from 'vitest';
import { allocate } from '../src/engine/index.js';
import { buildSeedRequests, requestsToVillageInputs, SEED_RESERVOIR_ID } from '../src/db/seed.js';
import { MemoryRepository } from '../src/db/store.js';
import { handleApiRequest } from '../src/handlers/service.js';

describe('Tier 1 metrics and endpoints', () => {
  let repo: MemoryRepository;

  beforeEach(() => {
    repo = new MemoryRepository(true);
  });

  it('computes floorsMet and starvedCount accurately across seed policies', () => {
    const villages = requestsToVillageInputs(buildSeedRequests());

    const fcfs = allocate({
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: 100000,
      villages,
      policy: 'fcfs',
    });
    expect(fcfs.ok).toBe(true);
    if (fcfs.ok) {
      expect(fcfs.value.metrics.floorsMet).toBe(3); // A, B, C met; D, E starved
      expect(fcfs.value.metrics.starvedCount).toBe(2); // D, E
    }

    const equal = allocate({
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: 100000,
      villages,
      policy: 'equal',
    });
    expect(equal.ok).toBe(true);
    if (equal.ok) {
      expect(equal.value.metrics.floorsMet).toBe(3); // A, C, D met; B (24k), E (22k) missed
      expect(equal.value.metrics.starvedCount).toBe(0);
    }

    const ice = allocate({
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: 100000,
      villages,
      policy: 'iceledger',
    });
    expect(ice.ok).toBe(true);
    if (ice.ok) {
      expect(ice.value.metrics.floorsMet).toBe(5);
      expect(ice.value.metrics.starvedCount).toBe(0);
    }
  });

  it('POST /compare exposes verdict, floorsMet, and starvedCount', async () => {
    const res = await handleApiRequest({
      method: 'POST',
      path: '/compare',
      rawBody: JSON.stringify({ availableWaterOverride: 100000, persist: false }),
      repo,
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.verdict).toBe(
      'Only IceLedger meets every floor (5/5), starves 0 villages, and breaks 0 rules.'
    );
    const fcfs = res.body.fcfs as { metrics: { floorsMet: number; starvedCount: number } };
    expect(fcfs.metrics.floorsMet).toBe(3);
    expect(fcfs.metrics.starvedCount).toBe(2);
  });

  it('POST /runs/clear-demo keeps only the 3 seeded baseline runs', async () => {
    await handleApiRequest({
      method: 'POST',
      path: '/allocate',
      rawBody: JSON.stringify({ policy: 'fcfs', persist: true }),
      repo,
    });
    await handleApiRequest({
      method: 'POST',
      path: '/allocate',
      rawBody: JSON.stringify({ policy: 'equal', persist: true }),
      repo,
    });
    const before = await handleApiRequest({ method: 'GET', path: '/runs', repo });
    expect(before.body.count).toBe(5);

    const cleared = await handleApiRequest({ method: 'POST', path: '/runs/clear-demo', repo });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.body.removedCount).toBe(2);
    expect(cleared.body.count).toBe(3);
    const keptIds = (cleared.body.runs as Array<{ id: string }>).map((r) => r.id).sort();
    expect(keptIds).toEqual(['seed-run-equal', 'seed-run-fcfs', 'seed-run-iceledger']);
  });

  it('approving an older run surfaces it as latestRun on GET /state', async () => {
    await handleApiRequest({
      method: 'POST',
      path: '/allocate',
      rawBody: JSON.stringify({ policy: 'fcfs', persist: true }),
      repo,
    });
    const approveRes = await handleApiRequest({
      method: 'POST',
      path: '/runs/seed-run-equal/approve',
      rawBody: JSON.stringify({ approvedBy: 'Committee' }),
      repo,
    });
    expect(approveRes.statusCode).toBe(200);

    const stateRes = await handleApiRequest({ method: 'GET', path: '/state', repo });
    const latest = stateRes.body.latestRun as { id: string; approvalStatus: string };
    expect(latest.id).toBe('seed-run-equal');
    expect(latest.approvalStatus).toBe('approved');
  });
});
