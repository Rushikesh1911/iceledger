import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRepository } from '../src/db/store.js';
import { handleApiRequest } from '../src/handlers/service.js';

describe('IceLedger API handlers', () => {
  let repo: MemoryRepository;

  beforeEach(() => {
    repo = new MemoryRepository(true);
  });

  it('GET /health returns healthy status', async () => {
    const res = await handleApiRequest({ method: 'GET', path: '/health', repo });
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.isSimulated).toBe(true);
  });

  it('GET /state returns seeded reservoir, 5 villages, 5 requests, and pre-seeded runs', async () => {
    const res = await handleApiRequest({ method: 'GET', path: '/state', repo });
    expect(res.statusCode).toBe(200);
    expect((res.body.reservoir as { availableWater: number }).availableWater).toBe(100000);
    expect((res.body.villages as unknown[]).length).toBe(5);
    expect((res.body.requests as unknown[]).length).toBe(5);
    expect(res.body.runCount).toBe(3);
  });

  it('PUT /requests/:villageId validates and persists edits', async () => {
    // Reject minimum > requested
    const bad = await handleApiRequest({
      method: 'PUT',
      path: '/requests/A',
      rawBody: JSON.stringify({ requested: 10000, minimum: 20000 }),
      repo,
    });
    expect(bad.statusCode).toBe(400);

    // Accept valid update
    const ok = await handleApiRequest({
      method: 'PUT',
      path: '/requests/A',
      rawBody: JSON.stringify({ requested: 38000, urgency: 'Critical' }),
      repo,
    });
    expect(ok.statusCode).toBe(200);
    expect((ok.body.request as { requested: number; urgency: string }).requested).toBe(38000);
    expect((ok.body.request as { urgency: string }).urgency).toBe('Critical');
  });

  it('POST /allocate computes deterministically, persists, and supports approval', async () => {
    const alloc = await handleApiRequest({
      method: 'POST',
      path: '/allocate',
      rawBody: JSON.stringify({ policy: 'iceledger', persist: true }),
      repo,
    });
    expect(alloc.statusCode).toBe(200);
    const run = alloc.body.run as { id: string; approvalStatus: string; totals: { totalAllocated: number } };
    expect(run.totals.totalAllocated).toBe(100000);
    expect(run.approvalStatus).toBe('draft');

    const approved = await handleApiRequest({
      method: 'POST',
      path: `/runs/${run.id}/approve`,
      rawBody: JSON.stringify({ approvedBy: 'Judge Demo' }),
      repo,
    });
    expect(approved.statusCode).toBe(200);
    expect((approved.body.run as { approvalStatus: string }).approvalStatus).toBe('approved');
  });

  it('POST /compare runs all 3 policies with override and entitlementsAreHard toggle', async () => {
    const cmp = await handleApiRequest({
      method: 'POST',
      path: '/compare',
      rawBody: JSON.stringify({
        availableWaterOverride: 80000,
        persist: false,
        config: { entitlementsAreHard: true },
      }),
      repo,
    });
    expect(cmp.statusCode).toBe(200);
    expect(cmp.body.availableWater).toBe(80000);
    const ice = cmp.body.iceledger as { shortageMode: boolean; totals: { totalAllocated: number } };
    expect(ice.shortageMode).toBe(true); // floors 83k > 80k
    expect(ice.totals.totalAllocated).toBe(80000);
    expect(typeof cmp.body.summary).toBe('string');
    expect((cmp.body.summary as string)).toContain('SHORTAGE MODE');
  });

  it('POST /seed restores demo data cleanly', async () => {
    await handleApiRequest({
      method: 'PUT',
      path: '/requests/A',
      rawBody: JSON.stringify({ requested: 50000 }),
      repo,
    });
    const reset = await handleApiRequest({ method: 'POST', path: '/seed', repo });
    expect(reset.statusCode).toBe(200);
    const reqs = reset.body.requests as Array<{ villageId: string; requested: number }>;
    expect(reqs.find((r) => r.villageId === 'A')?.requested).toBe(35000);
    expect((reset.body.runs as unknown[]).length).toBe(3);
  });

  it('rejects malformed JSON and unknown routes cleanly', async () => {
    const badJson = await handleApiRequest({
      method: 'POST',
      path: '/allocate',
      rawBody: '{not json',
      repo,
    });
    expect(badJson.statusCode).toBe(400);

    const notFound = await handleApiRequest({
      method: 'GET',
      path: '/does-not-exist',
      repo,
    });
    expect(notFound.statusCode).toBe(404);
  });
});
