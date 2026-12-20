import { randomUUID } from 'node:crypto';
import {
  allocate,
  comparePolicies,
  DEFAULT_SEASON_TRANCHES,
  planSeason,
  type AllocationResult,
} from '../engine/index.js';
import { requestsToVillageInputs, SEED_RESERVOIR_ID } from '../db/seed.js';
import { type IceLedgerRepository } from '../db/store.js';
import { resultToRunRecord, type AllocationRunRecord } from '../db/types.js';
import { getLehWeatherAndCurve } from './weather.js';
import {
  approveRunSchema,
  compareBodySchema,
  runAllocationBodySchema,
  seasonBodySchema,
  updateRequestSchema,
} from '../schemas/api.js';

export interface ServiceResponse {
  statusCode: number;
  body: Record<string, unknown>;
}

const MAX_BODY_BYTES = 64 * 1024;

function buildComparisonVerdict(
  fcfs: AllocationResult,
  equal: AllocationResult,
  iceledger: AllocationResult
): string {
  const total = iceledger.results.length;
  const clean = [
    { name: 'FCFS', r: fcfs },
    { name: 'Equal', r: equal },
    { name: 'IceLedger', r: iceledger },
  ].filter(
    ({ r }) =>
      r.metrics.floorsMet === total &&
      r.metrics.entitlementViolationsCount === 0 &&
      r.metrics.belowMinimumCount === 0 &&
      r.metrics.starvedCount === 0
  );

  if (clean.length === 1 && clean[0]!.name === 'IceLedger') {
    return `Only IceLedger meets every floor (${total}/${total}), starves 0 villages, and breaks 0 rules.`;
  }
  if (clean.length === 3) {
    return `Seasonal budget meets full demand — all three policies meet every floor (${total}/${total}) with 0 broken rules.`;
  }
  if (clean.length > 0) {
    return `${clean.map((c) => c.name).join(' and ')} meet every floor (${total}/${total}) with 0 broken rules.`;
  }
  if (iceledger.shortageMode) {
    return `Shortage mode: floors (${iceledger.totals.totalFloors.toLocaleString('en-US')} L) exceed the seasonal budget. IceLedger keeps ${iceledger.metrics.starvedCount} starved and explicitly flags ${iceledger.violations.length} shortfall(s).`;
  }
  return `No policy satisfies all hard constraints cleanly under this configuration — inspect flagged shortfalls below.`;
}

function buildComparisonSummary(
  fcfs: AllocationResult,
  equal: AllocationResult,
  iceledger: AllocationResult
): string {
  const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
  const fcfsZeroed = fcfs.results.filter((r) => r.requested > 0 && r.allocated === 0);
  const criticalVillage = [...iceledger.results].sort((a, b) => {
    const rank = { Critical: 4, High: 3, Medium: 2, Low: 1 };
    return rank[b.urgency] - rank[a.urgency];
  })[0];

  const parts: string[] = [];

  if (fcfsZeroed.length > 0) {
    parts.push(
      `First-Come-First-Served leaves ${fcfsZeroed.map((v) => v.villageName).join(' and ')} with 0 L and causes ${fcfs.violations.length} constraint violation(s).`
    );
  } else {
    parts.push(
      `First-Come-First-Served allocates strictly by arrival order and records ${fcfs.violations.length} constraint violation(s).`
    );
  }

  parts.push(
    `Equal sharing spreads water evenly (min fulfilment ${Math.round(equal.metrics.minFulfilmentRatio * 100)}%, std-dev ${equal.metrics.fulfilmentStdDev.toFixed(2)}) but records ${equal.metrics.entitlementViolationsCount} entitlement violation(s) and ${equal.metrics.belowMinimumCount} minimum shortfall(s).`
  );

  const iceEntViol = iceledger.metrics.entitlementViolationsCount;
  const iceMinViol = iceledger.metrics.belowMinimumCount;
  if (iceledger.shortageMode) {
    parts.push(
      `IceLedger enters SHORTAGE MODE because hard floors (${fmt(iceledger.totals.totalFloors)} L) exceed available supply (${fmt(iceledger.totals.availableWater)} L), explicitly flagging ${iceEntViol} entitlement and ${iceMinViol} minimum shortfall(s).`
    );
  } else {
    const critNote =
      criticalVillage
        ? ` ${criticalVillage.villageName} (${criticalVillage.urgency} urgency) receives ${fmt(criticalVillage.allocated)} L (${Math.round(criticalVillage.percentFulfilled)}%).`
        : '';
    parts.push(
      `IceLedger protects all hard floors first (${fmt(iceledger.totals.totalFloors)} L) with ${iceEntViol} entitlement violation(s) and ${iceMinViol} minimum shortfall(s), then allocates the remaining ${fmt(Math.max(0, iceledger.totals.totalAllocated - iceledger.totals.totalFloors))} L by priority.${critNote}`
    );
  }

  return parts.join(' ');
}

function logAllocationEvent(params: {
  runId: string;
  policy: string;
  persisted: boolean;
  shortageMode: boolean;
  totals: AllocationResult['totals'];
  violationsCount: number;
}) {
  // Structured JSON log line for AWS CloudWatch Logs evidence
  console.log(
    JSON.stringify({
      level: 'INFO',
      event: 'allocation_run',
      runId: params.runId,
      policy: params.policy,
      persisted: params.persisted,
      shortageMode: params.shortageMode,
      totals: params.totals,
      violationsCount: params.violationsCount,
      timestamp: new Date().toISOString(),
    })
  );
}

function parseJsonBody(rawBody?: string | null): { ok: true; value: unknown } | { ok: false; res: ServiceResponse } {
  if (!rawBody || rawBody.trim() === '') {
    return { ok: true, value: {} };
  }
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return {
      ok: false,
      res: {
        statusCode: 413,
        body: { ok: false, error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' } },
      },
    };
  }
  try {
    return { ok: true, value: JSON.parse(rawBody) };
  } catch {
    return {
      ok: false,
      res: {
        statusCode: 400,
        body: { ok: false, error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } },
      },
    };
  }
}

export async function handleApiRequest(params: {
  method: string;
  path: string;
  rawBody?: string | null;
  repo: IceLedgerRepository;
}): Promise<ServiceResponse> {
  const { repo } = params;
  const method = params.method.toUpperCase();
  const path = params.path.replace(/\/+$/, '') || '/';

  // GET /health
  if (method === 'GET' && path === '/health') {
    return {
      statusCode: 200,
      body: {
        ok: true,
        status: 'healthy',
        service: 'iceledger-backend',
        storageMode: repo.mode,
        reservoirId: SEED_RESERVOIR_ID,
        isSimulated: true,
        timestamp: new Date().toISOString(),
      },
    };
  }

  await repo.ensureSeeded();

  // GET /weather (or /weather?year=2025)
  const weatherMatch = path.match(/^\/weather(?:\/(\d{4}))?$/);
  if (method === 'GET' && weatherMatch) {
    const rawYear = weatherMatch[1] ? Number(weatherMatch[1]) : 2025;
    const reservoir = await repo.getReservoir(SEED_RESERVOIR_ID);
    const budget = reservoir?.availableWater ?? 100_000;
    const payload = await getLehWeatherAndCurve({
      year: rawYear,
      totalBudgetLitres: budget,
    });
    return {
      statusCode: 200,
      body: payload as unknown as Record<string, unknown>,
    };
  }

  // GET /state
  if (method === 'GET' && path === '/state') {
    const [reservoir, villages, requests, runs] = await Promise.all([
      repo.getReservoir(SEED_RESERVOIR_ID),
      repo.listVillages(SEED_RESERVOIR_ID),
      repo.listRequests(SEED_RESERVOIR_ID),
      repo.listRuns(SEED_RESERVOIR_ID),
    ]);
    return {
      statusCode: 200,
      body: {
        ok: true,
        reservoir,
        villages,
        requests,
        latestRun: runs[0] ?? null,
        runCount: runs.length,
        storageMode: repo.mode,
        isSimulated: true,
      },
    };
  }

  // POST /seed or POST /reset (resets ONLY the seeded demo reservoir)
  if (method === 'POST' && (path === '/seed' || path === '/reset')) {
    const seeded = await repo.resetDemoSeed();
    console.log(
      JSON.stringify({
        level: 'INFO',
        event: 'demo_data_reset',
        reservoirId: SEED_RESERVOIR_ID,
        preseededRuns: seeded.runs.length,
        timestamp: new Date().toISOString(),
      })
    );
    return {
      statusCode: 200,
      body: {
        ok: true,
        message: 'Demo data reset to Ladakh Community Ice Reservoir seed state.',
        reservoir: seeded.reservoir,
        villages: seeded.villages,
        requests: seeded.requests,
        latestRun: seeded.runs[seeded.runs.length - 1] ?? null,
        runs: [...seeded.runs].sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
        isSimulated: true,
      },
    };
  }

  // PUT /requests/:villageId
  const reqMatch = path.match(/^\/requests\/([A-Za-z0-9_-]{1,32})$/);
  if (method === 'PUT' && reqMatch) {
    const villageId = reqMatch[1]!;
    const parsedJson = parseJsonBody(params.rawBody);
    if (!parsedJson.ok) return parsedJson.res;

    const parsed = updateRequestSchema.safeParse(parsedJson.value);
    if (!parsed.success) {
      return {
        statusCode: 400,
        body: {
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid request payload',
            issues: parsed.error.issues,
          },
        },
      };
    }

    const existing = await repo.getRequestByVillage(SEED_RESERVOIR_ID, villageId);
    if (!existing) {
      return {
        statusCode: 404,
        body: {
          ok: false,
          error: { code: 'NOT_FOUND', message: `Village request "${villageId}" not found.` },
        },
      };
    }

    const updated = {
      ...existing,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };

    if (updated.minimum > updated.requested) {
      return {
        statusCode: 400,
        body: {
          ok: false,
          error: {
            code: 'MINIMUM_EXCEEDS_REQUEST',
            message: `Minimum (${updated.minimum.toLocaleString('en-US')} L) cannot exceed request (${updated.requested.toLocaleString('en-US')} L).`,
          },
        },
      };
    }

    const saved = await repo.saveRequest(updated);
    return {
      statusCode: 200,
      body: { ok: true, request: saved, isSimulated: true },
    };
  }

  // POST /allocate
  if (method === 'POST' && path === '/allocate') {
    const parsedJson = parseJsonBody(params.rawBody);
    if (!parsedJson.ok) return parsedJson.res;

    const parsed = runAllocationBodySchema.safeParse(parsedJson.value);
    if (!parsed.success) {
      return {
        statusCode: 400,
        body: {
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid allocation payload',
            issues: parsed.error.issues,
          },
        },
      };
    }

    const [reservoir, requests] = await Promise.all([
      repo.getReservoir(SEED_RESERVOIR_ID),
      repo.listRequests(SEED_RESERVOIR_ID),
    ]);
    if (!reservoir) {
      return {
        statusCode: 404,
        body: { ok: false, error: { code: 'NOT_FOUND', message: 'Reservoir not found.' } },
      };
    }

    const availableWater =
      parsed.data.availableWaterOverride ?? reservoir.availableWater;
    const engineOut = allocate({
      reservoirId: reservoir.id,
      reservoirName: reservoir.name,
      availableWater,
      villages: requestsToVillageInputs(requests),
      policy: parsed.data.policy,
      config: parsed.data.config,
    });

    if (!engineOut.ok) {
      return {
        statusCode: 400,
        body: { ok: false, error: engineOut.error },
      };
    }

    const runId = `run-${parsed.data.policy}-${randomUUID().slice(0, 8)}`;
    const policyTitles: Record<string, string> = {
      fcfs: 'First-Come-First-Served',
      equal: 'Equal Share',
      iceledger: 'IceLedger Recommended',
    };
    const record: AllocationRunRecord = resultToRunRecord({
      id: runId,
      result: engineOut.value,
      label:
        parsed.data.label ||
        `${policyTitles[parsed.data.policy] ?? parsed.data.policy} (${availableWater.toLocaleString('en-US')} L)`,
      timestamp: new Date().toISOString(),
      approvalStatus: 'draft',
    });

    if (parsed.data.persist) {
      await repo.saveRun(record);
    }

    logAllocationEvent({
      runId,
      policy: record.policy,
      persisted: parsed.data.persist,
      shortageMode: record.shortageMode,
      totals: record.totals,
      violationsCount: record.violations.length,
    });

    return {
      statusCode: 200,
      body: {
        ok: true,
        run: record,
        persisted: parsed.data.persist,
        isSimulated: true,
      },
    };
  }

  // POST /compare
  if (method === 'POST' && path === '/compare') {
    const parsedJson = parseJsonBody(params.rawBody);
    if (!parsedJson.ok) return parsedJson.res;

    const parsed = compareBodySchema.safeParse(parsedJson.value);
    if (!parsed.success) {
      return {
        statusCode: 400,
        body: {
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid compare payload',
            issues: parsed.error.issues,
          },
        },
      };
    }

    const [reservoir, requests] = await Promise.all([
      repo.getReservoir(SEED_RESERVOIR_ID),
      repo.listRequests(SEED_RESERVOIR_ID),
    ]);
    if (!reservoir) {
      return {
        statusCode: 404,
        body: { ok: false, error: { code: 'NOT_FOUND', message: 'Reservoir not found.' } },
      };
    }

    const availableWater =
      parsed.data.availableWaterOverride ?? reservoir.availableWater;
    const compared = comparePolicies({
      reservoirId: reservoir.id,
      reservoirName: reservoir.name,
      availableWater,
      villages: requestsToVillageInputs(requests),
      config: parsed.data.config,
    });

    if (!compared.ok) {
      return { statusCode: 400, body: { ok: false, error: compared.error } };
    }

    const { fcfs, equal, iceledger } = compared.value;
    const summary = buildComparisonSummary(fcfs, equal, iceledger);
    const verdict = buildComparisonVerdict(fcfs, equal, iceledger);
    const batchId = randomUUID().slice(0, 8);
    const persistedRunIds: string[] = [];
    const now = new Date().toISOString();

    if (parsed.data.persist) {
      for (const [policy, result] of [
        ['fcfs', fcfs],
        ['equal', equal],
        ['iceledger', iceledger],
      ] as const) {
        const id = `cmp-${batchId}-${policy}`;
        const runRec = resultToRunRecord({
          id,
          result,
          label: parsed.data.label
            ? `${parsed.data.label} (${policy})`
            : `Compare (${availableWater.toLocaleString('en-US')} L) – ${policy}`,
          timestamp: now,
          approvalStatus: 'draft',
        });
        await repo.saveRun(runRec);
        persistedRunIds.push(id);
        logAllocationEvent({
          runId: id,
          policy,
          persisted: true,
          shortageMode: result.shortageMode,
          totals: result.totals,
          violationsCount: result.violations.length,
        });
      }
    } else {
      logAllocationEvent({
        runId: `preview-${batchId}`,
        policy: 'compare',
        persisted: false,
        shortageMode: iceledger.shortageMode,
        totals: iceledger.totals,
        violationsCount: iceledger.violations.length,
      });
    }

    return {
      statusCode: 200,
      body: {
        ok: true,
        availableWater,
        entitlementsAreHard: iceledger.policySnapshot.entitlementsAreHard,
        fcfs,
        equal,
        iceledger,
        summary,
        verdict,
        persisted: parsed.data.persist,
        persistedRunIds,
        timestamp: now,
        isSimulated: true,
      },
    };
  }

  // POST /season (time-phased weekly release plan)
  if (method === 'POST' && path === '/season') {
    const parsedJson = parseJsonBody(params.rawBody);
    if (!parsedJson.ok) return parsedJson.res;

    const parsed = seasonBodySchema.safeParse(parsedJson.value);
    if (!parsed.success) {
      return {
        statusCode: 400,
        body: {
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid season plan payload',
            issues: parsed.error.issues,
          },
        },
      };
    }

    const [reservoir, requests] = await Promise.all([
      repo.getReservoir(SEED_RESERVOIR_ID),
      repo.listRequests(SEED_RESERVOIR_ID),
    ]);
    if (!reservoir) {
      return {
        statusCode: 404,
        body: { ok: false, error: { code: 'NOT_FOUND', message: 'Reservoir not found.' } },
      };
    }

    const villages = requestsToVillageInputs(requests);
    const weeklyTranches = parsed.data.tranches ?? [...DEFAULT_SEASON_TRANCHES];
    const weekOverrides: Record<number, number> = {};
    if (parsed.data.weekOverrides) {
      for (const [k, v] of Object.entries(parsed.data.weekOverrides)) {
        weekOverrides[Number(k)] = v;
      }
    }

    const planOut = planSeason({
      reservoirId: reservoir.id,
      policy: parsed.data.policy,
      weeklyTranches,
      villages,
      config: parsed.data.config,
      weekOverrides,
    });
    if (!planOut.ok) {
      return { statusCode: 400, body: { ok: false, error: planOut.error } };
    }

    // Also compute FCFS & IceLedger mini side-by-side server-side (zero math in frontend)
    const fcfsOut = planSeason({
      reservoirId: reservoir.id,
      policy: 'fcfs',
      weeklyTranches,
      villages,
      config: parsed.data.config,
      weekOverrides,
    });
    const iceOut = planSeason({
      reservoirId: reservoir.id,
      policy: 'iceledger',
      weeklyTranches,
      villages,
      config: parsed.data.config,
      weekOverrides,
    });

    console.log(
      JSON.stringify({
        level: 'INFO',
        event: 'season_plan_run',
        policy: parsed.data.policy,
        weeks: weeklyTranches.length,
        totalTranches: planOut.value.totals.totalTranches,
        totalAllocated: planOut.value.totals.totalAllocated,
        replannedFromWeek: planOut.value.replannedFromWeek,
        timestamp: new Date().toISOString(),
      })
    );

    return {
      statusCode: 200,
      body: {
        ok: true,
        plan: planOut.value,
        fcfsComparison: fcfsOut.ok ? fcfsOut.value : null,
        iceledgerComparison: iceOut.ok ? iceOut.value : null,
        isSimulated: true,
      },
    };
  }

  // GET /runs
  if (method === 'GET' && path === '/runs') {
    const runs = await repo.listRuns(SEED_RESERVOIR_ID);
    return {
      statusCode: 200,
      body: { ok: true, runs, count: runs.length, isSimulated: true },
    };
  }

  // POST /runs/clear-demo (keeps only the 3 seeded baseline runs)
  if (method === 'POST' && path === '/runs/clear-demo') {
    const result = await repo.clearExtraRuns(SEED_RESERVOIR_ID);
    console.log(
      JSON.stringify({
        level: 'INFO',
        event: 'demo_runs_cleared',
        reservoirId: SEED_RESERVOIR_ID,
        removedCount: result.removed,
        keptCount: result.kept.length,
        timestamp: new Date().toISOString(),
      })
    );
    return {
      statusCode: 200,
      body: {
        ok: true,
        removedCount: result.removed,
        runs: result.kept,
        count: result.kept.length,
        message: `Removed ${result.removed} extra run(s). Kept the 3 seeded baseline runs.`,
        isSimulated: true,
      },
    };
  }

  // GET /runs/:runId
  const runMatch = path.match(/^\/runs\/([A-Za-z0-9_-]{1,80})$/);
  if (method === 'GET' && runMatch) {
    const run = await repo.getRun(runMatch[1]!);
    if (!run) {
      return {
        statusCode: 404,
        body: { ok: false, error: { code: 'NOT_FOUND', message: 'Allocation run not found.' } },
      };
    }
    return { statusCode: 200, body: { ok: true, run, isSimulated: true } };
  }

  // POST /runs/:runId/approve
  const approveMatch = path.match(/^\/runs\/([A-Za-z0-9_-]{1,80})\/approve$/);
  if (method === 'POST' && approveMatch) {
    const parsedJson = parseJsonBody(params.rawBody);
    if (!parsedJson.ok) return parsedJson.res;
    const parsed = approveRunSchema.safeParse(parsedJson.value);
    if (!parsed.success) {
      return {
        statusCode: 400,
        body: { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid approval payload.' } },
      };
    }
    const updated = await repo.approveRun(approveMatch[1]!, parsed.data.approvedBy);
    if (!updated) {
      return {
        statusCode: 404,
        body: { ok: false, error: { code: 'NOT_FOUND', message: 'Allocation run not found.' } },
      };
    }
    return { statusCode: 200, body: { ok: true, run: updated, isSimulated: true } };
  }

  return {
    statusCode: 404,
    body: {
      ok: false,
      error: { code: 'ROUTE_NOT_FOUND', message: `No handler for ${method} ${path}` },
    },
  };
}
