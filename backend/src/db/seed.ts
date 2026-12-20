import { allocate, type VillageInput } from '../engine/index.js';
import {
  resultToRunRecord,
  type AllocationRunRecord,
  type ReservoirRecord,
  type VillageRecord,
  type WaterRequestRecord,
} from './types.js';

export const SEED_RESERVOIR_ID = 'ladakh-demo-01';
export const SEED_AVAILABLE_WATER = 100_000;
export const SEED_RUN_IDS: readonly string[] = [
  'seed-run-fcfs',
  'seed-run-equal',
  'seed-run-iceledger',
];

export function buildSeedReservoir(now = '2026-03-01T12:30:00.000Z'): ReservoirRecord {
  return {
    id: SEED_RESERVOIR_ID,
    name: 'Ladakh Community Ice Reservoir – Demo',
    location: 'Simulated Valley Cluster (Leh District, Demo)',
    seasonLabel: 'Spring Melt 2026 (Simulated)',
    availableWater: SEED_AVAILABLE_WATER,
    unit: 'L',
    isSimulated: true,
    updatedAt: now,
  };
}

export function buildSeedVillages(): VillageRecord[] {
  return [
    { id: 'A', reservoirId: SEED_RESERVOIR_ID, name: 'Village A', crop: 'Barley', areaHa: 12, isSimulated: true },
    { id: 'B', reservoirId: SEED_RESERVOIR_ID, name: 'Village B', crop: 'Vegetables', areaHa: 18, isSimulated: true },
    { id: 'C', reservoirId: SEED_RESERVOIR_ID, name: 'Village C', crop: 'Barley', areaHa: 9, isSimulated: true },
    { id: 'D', reservoirId: SEED_RESERVOIR_ID, name: 'Village D', crop: 'Peas', areaHa: 7, isSimulated: true },
    { id: 'E', reservoirId: SEED_RESERVOIR_ID, name: 'Village E', crop: 'Vegetables', areaHa: 10, isSimulated: true },
  ];
}

export function buildSeedRequests(now = '2026-03-01T12:30:00.000Z'): WaterRequestRecord[] {
  return [
    {
      id: 'req-A',
      reservoirId: SEED_RESERVOIR_ID,
      villageId: 'A',
      villageName: 'Village A',
      crop: 'Barley',
      cropStage: 'Flowering',
      areaHa: 12,
      urgency: 'High',
      requested: 35000,
      minimum: 15000,
      entitlement: 0,
      previousFulfilment: 0.7,
      submittedAt: '2026-03-01T08:00:00.000Z',
      isSimulated: true,
      updatedAt: now,
    },
    {
      id: 'req-B',
      reservoirId: SEED_RESERVOIR_ID,
      villageId: 'B',
      villageName: 'Village B',
      crop: 'Vegetables',
      cropStage: 'Vegetative',
      areaHa: 18,
      urgency: 'High',
      requested: 40000,
      minimum: 20000,
      entitlement: 24000,
      previousFulfilment: 0.6,
      submittedAt: '2026-03-01T09:00:00.000Z',
      isSimulated: true,
      updatedAt: now,
    },
    {
      id: 'req-C',
      reservoirId: SEED_RESERVOIR_ID,
      villageId: 'C',
      villageName: 'Village C',
      crop: 'Barley',
      cropStage: 'Vegetative',
      areaHa: 9,
      urgency: 'Medium',
      requested: 25000,
      minimum: 10000,
      entitlement: 0,
      previousFulfilment: 0.8,
      submittedAt: '2026-03-01T10:00:00.000Z',
      isSimulated: true,
      updatedAt: now,
    },
    {
      id: 'req-D',
      reservoirId: SEED_RESERVOIR_ID,
      villageId: 'D',
      villageName: 'Village D',
      crop: 'Peas',
      cropStage: 'Flowering',
      areaHa: 7,
      urgency: 'Critical',
      requested: 30000,
      minimum: 12000,
      entitlement: 0,
      previousFulfilment: 0.5,
      submittedAt: '2026-03-01T11:00:00.000Z',
      isSimulated: true,
      updatedAt: now,
    },
    {
      id: 'req-E',
      reservoirId: SEED_RESERVOIR_ID,
      villageId: 'E',
      villageName: 'Village E',
      crop: 'Vegetables',
      cropStage: 'Establishment',
      areaHa: 10,
      urgency: 'Medium',
      requested: 30000,
      minimum: 10000,
      entitlement: 22000,
      previousFulfilment: 0.55,
      submittedAt: '2026-03-01T12:00:00.000Z',
      isSimulated: true,
      updatedAt: now,
    },
  ];
}

export function requestsToVillageInputs(requests: WaterRequestRecord[]): VillageInput[] {
  return [...requests]
    .sort((a, b) => a.villageId.localeCompare(b.villageId))
    .map((r) => ({
      id: r.villageId,
      name: r.villageName,
      crop: r.crop,
      cropStage: r.cropStage,
      areaHa: r.areaHa,
      urgency: r.urgency,
      requested: r.requested,
      minimum: r.minimum,
      entitlement: r.entitlement,
      previousFulfilment: r.previousFulfilment,
      submittedAt: r.submittedAt,
    }));
}

/**
 * Pre-seed one saved run of each policy so History and Compare are never empty.
 */
export function buildSeedRuns(requests: WaterRequestRecord[]): AllocationRunRecord[] {
  const villageInputs = requestsToVillageInputs(requests);
  const configs = [
    {
      id: 'seed-run-fcfs',
      policy: 'fcfs' as const,
      label: 'Baseline: First-Come-First-Served (Seed)',
      timestamp: '2026-03-01T12:31:00.000Z',
    },
    {
      id: 'seed-run-equal',
      policy: 'equal' as const,
      label: 'Baseline: Equal Share (Seed)',
      timestamp: '2026-03-01T12:32:00.000Z',
    },
    {
      id: 'seed-run-iceledger',
      policy: 'iceledger' as const,
      label: 'Baseline: IceLedger Recommended (Seed)',
      timestamp: '2026-03-01T12:33:00.000Z',
    },
  ];

  const runs: AllocationRunRecord[] = [];
  for (const cfg of configs) {
    const res = allocate({
      reservoirId: SEED_RESERVOIR_ID,
      availableWater: SEED_AVAILABLE_WATER,
      villages: villageInputs,
      policy: cfg.policy,
    });
    if (res.ok) {
      runs.push(
        resultToRunRecord({
          id: cfg.id,
          result: res.value,
          label: cfg.label,
          timestamp: cfg.timestamp,
          approvalStatus: cfg.policy === 'iceledger' ? 'approved' : 'draft',
        })
      );
    }
  }
  return runs;
}
