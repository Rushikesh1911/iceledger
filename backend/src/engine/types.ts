export type PolicyType = 'fcfs' | 'equal' | 'iceledger';

export type CropStage = 'Maturity' | 'Establishment' | 'Vegetative' | 'Flowering';

export type UrgencyLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export interface VillageInput {
  id: string;
  name: string;
  crop: string;
  cropStage: CropStage;
  areaHa: number;
  urgency: UrgencyLevel;
  requested: number;
  minimum: number;
  entitlement: number;
  previousFulfilment: number; // 0..1
  submittedAt: string; // ISO timestamp or sortable order string
}

export interface PriorityWeights {
  entitlement: number;
  cropStage: number;
  urgency: number;
  area: number;
  fairness: number;
}

export interface AllocationConfig {
  weights?: PriorityWeights;
  entitlementsAreHard?: boolean;
}

export interface AllocationInput {
  reservoirId: string;
  reservoirName?: string;
  availableWater: number;
  villages: VillageInput[];
  policy: PolicyType;
  config?: AllocationConfig;
}

export type ValidationErrorCode =
  | 'EMPTY_VILLAGES'
  | 'DUPLICATE_VILLAGE_ID'
  | 'INVALID_NUMBER'
  | 'NEGATIVE_VALUE'
  | 'NON_INTEGER'
  | 'MINIMUM_EXCEEDS_REQUEST'
  | 'INVALID_PREVIOUS_FULFILMENT'
  | 'INVALID_AREA'
  | 'INVALID_WEIGHTS'
  | 'INVALID_POLICY';

export interface EngineError {
  code: ValidationErrorCode;
  message: string;
  field?: string;
  villageId?: string;
}

export interface AllocationWarning {
  code: 'ENTITLEMENT_CAPPED_AT_REQUEST' | 'ZERO_TOTAL_DEMAND' | 'ALL_ZERO_WEIGHTS';
  message: string;
  villageId?: string;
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
  demandSatisfactionRate: number; // 0..1 (totalAllocated / totalRequested; 1 if totalRequested === 0)
  minFulfilmentRatio: number; // 0..1 across villages with request > 0 (1 if none)
  fulfilmentStdDev: number; // std-dev of fulfilment ratios across villages with request > 0
  entitlementViolationsCount: number;
  belowMinimumCount: number;
  floorsMet: number; // villages where allocated >= floor
  starvedCount: number; // villages where allocated === 0
}

export interface PolicySnapshot {
  policy: PolicyType;
  entitlementsAreHard: boolean;
  weights: PriorityWeights;
  cropStageScores: Record<CropStage, number>;
  urgencyScores: Record<UrgencyLevel, number>;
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
    villages: VillageInput[];
  };
}

export type EngineResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: EngineError };

export const CROP_STAGE_SCORES: Record<CropStage, number> = {
  Maturity: 0.25,
  Establishment: 0.5,
  Vegetative: 0.75,
  Flowering: 1.0,
};

export const URGENCY_SCORES: Record<UrgencyLevel, number> = {
  Low: 0.25,
  Medium: 0.5,
  High: 0.75,
  Critical: 1.0,
};

export const DEFAULT_WEIGHTS: PriorityWeights = {
  entitlement: 0.25,
  cropStage: 0.25,
  urgency: 0.2,
  area: 0.15,
  fairness: 0.15,
};

export const VALID_POLICIES: readonly PolicyType[] = ['fcfs', 'equal', 'iceledger'];
