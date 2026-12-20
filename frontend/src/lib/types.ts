export type PolicyType = 'fcfs' | 'equal' | 'iceledger';
export type CropStage = 'Maturity' | 'Establishment' | 'Vegetative' | 'Flowering';
export type UrgencyLevel = 'Low' | 'Medium' | 'High' | 'Critical';
export type ApprovalStatus = 'draft' | 'approved';

export interface ReservoirRecord {
  id: string;
  name: string;
  location: string;
  seasonLabel: string;
  availableWater: number;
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

export interface PriorityWeights {
  entitlement: number;
  cropStage: number;
  urgency: number;
  area: number;
  fairness: number;
}

export interface FactorContribution {
  factor: keyof PriorityWeights;
  label: string;
  rawScore: number;
  weight: number;
  contribution: number;
  detail: string;
}

export interface VillageAllocationResult {
  villageId: string;
  villageName: string;
  crop: string;
  cropStage: CropStage;
  areaHa: number;
  urgency: UrgencyLevel;
  submittedAt: string;
  requested: number;
  minimum: number;
  entitlement: number;
  effectiveEntitlement: number;
  floor: number;
  allocated: number;
  floorAllocated: number;
  extraAllocated: number;
  unmet: number;
  percentFulfilled: number;
  priorityScore: number | null;
  factorBreakdown: FactorContribution[];
  topFactors: FactorContribution[];
  entitlementMet: boolean;
  belowMinimum: boolean;
  explanation: string;
}

export interface PolicyViolation {
  type: 'ENTITLEMENT_SHORTFALL' | 'BELOW_MINIMUM';
  villageId: string;
  villageName: string;
  required: number;
  allocated: number;
  shortfall: number;
  reason: string;
}

export interface AllocationWarning {
  code: string;
  message: string;
  villageId?: string;
}

export interface AllocationTotals {
  availableWater: number;
  totalRequested: number;
  totalAllocated: number;
  unallocatedWater: number;
  totalUnmet: number;
  totalFloors: number;
  shortageAmount: number;
}

export interface FairnessMetrics {
  demandSatisfactionRate: number;
  minFulfilmentRatio: number;
  fulfilmentStdDev: number;
  entitlementViolationsCount: number;
  belowMinimumCount: number;
  floorsMet: number;
  starvedCount: number;
}

export interface PolicySnapshot {
  policy: PolicyType;
  entitlementsAreHard: boolean;
  weights: PriorityWeights;
  cropStageScores: Record<CropStage, number>;
  urgencyScores: Record<UrgencyLevel, number>;
}

export interface VillageInputSnapshot {
  id: string;
  name: string;
  crop: string;
  cropStage: CropStage;
  areaHa: number;
  urgency: UrgencyLevel;
  requested: number;
  minimum: number;
  entitlement: number;
  previousFulfilment: number;
  submittedAt: string;
}

export interface AllocationResult {
  policy: PolicyType;
  reservoirId: string;
  shortageMode: boolean;
  results: VillageAllocationResult[];
  totals: AllocationTotals;
  violations: PolicyViolation[];
  warnings: AllocationWarning[];
  metrics: FairnessMetrics;
  policySnapshot: PolicySnapshot;
  inputsSnapshot: {
    availableWater: number;
    villages: VillageInputSnapshot[];
  };
}

export interface AllocationRunRecord extends AllocationResult {
  id: string;
  label: string;
  timestamp: string;
  approvalStatus: ApprovalStatus;
  approvedAt?: string;
  approvedBy?: string;
  isSimulated: true;
}

export interface HealthResponse {
  ok: boolean;
  status: string;
  service: string;
  storageMode: string;
  reservoirId: string;
  isSimulated: boolean;
  timestamp: string;
}

export interface StateResponse {
  ok: boolean;
  reservoir: ReservoirRecord;
  villages: VillageRecord[];
  requests: WaterRequestRecord[];
  latestRun: AllocationRunRecord | null;
  runCount: number;
  storageMode: string;
  isSimulated: boolean;
}

export interface CompareResponse {
  ok: boolean;
  availableWater: number;
  entitlementsAreHard: boolean;
  fcfs: AllocationResult;
  equal: AllocationResult;
  iceledger: AllocationResult;
  summary: string;
  verdict: string;
  persisted: boolean;
  persistedRunIds: string[];
  timestamp: string;
  isSimulated: boolean;
}
