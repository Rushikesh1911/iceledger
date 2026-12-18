import type {
  AllocationResult,
  AllocationTotals,
  CropStage,
  FairnessMetrics,
  PolicySnapshot,
  PolicyType,
  PolicyViolation,
  UrgencyLevel,
  VillageAllocationResult,
  VillageInput,
  AllocationWarning,
} from '../engine/index.js';

export interface ReservoirRecord {
  id: string;
  name: string;
  location: string;
  seasonLabel: string;
  availableWater: number; // litres (integer)
  unit: 'L';
  isSimulated: true;
  updatedAt: string;
}

export interface VillageRecord {
  id: string;
  reservoirId: string;
  name: string;
  crop: string;
  areaHa: number;
  isSimulated: true;
}

export interface WaterRequestRecord {
  id: string;
  reservoirId: string;
  villageId: string;
  villageName: string;
  crop: string;
  cropStage: CropStage;
  areaHa: number;
  urgency: UrgencyLevel;
  requested: number;
  minimum: number;
  entitlement: number;
  previousFulfilment: number;
  submittedAt: string;
  isSimulated: true;
  updatedAt: string;
}

export type ApprovalStatus = 'draft' | 'approved';

export interface AllocationRunRecord {
  id: string;
  reservoirId: string;
  policy: PolicyType;
  label: string;
  shortageMode: boolean;
  policySnapshot: PolicySnapshot;
  inputsSnapshot: {
    availableWater: number;
    villages: VillageInput[];
  };
  results: VillageAllocationResult[];
  totals: AllocationTotals;
  violations: PolicyViolation[];
  warnings: AllocationWarning[];
  metrics: FairnessMetrics;
  timestamp: string;
  approvalStatus: ApprovalStatus;
  approvedAt?: string;
  approvedBy?: string;
  isSimulated: true;
}

export function resultToRunRecord(params: {
  id: string;
  result: AllocationResult;
  label: string;
  timestamp: string;
  approvalStatus?: ApprovalStatus;
}): AllocationRunRecord {
  const { id, result, label, timestamp, approvalStatus = 'draft' } = params;
  return {
    id,
    reservoirId: result.reservoirId,
    policy: result.policy,
    label,
    shortageMode: result.shortageMode,
    policySnapshot: result.policySnapshot,
    inputsSnapshot: result.inputsSnapshot,
    results: result.results,
    totals: result.totals,
    violations: result.violations,
    warnings: result.warnings,
    metrics: result.metrics,
    timestamp,
    approvalStatus,
    isSimulated: true,
  };
}
