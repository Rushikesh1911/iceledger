export { allocate, comparePolicies } from './policies.js';
export { distributeWithCaps } from './rounding.js';
export { computePriorityScores } from './scoring.js';
export { validateAllocationInput } from './validation.js';
export { computeFairnessMetrics } from './metrics.js';
export {
  CROP_STAGE_SCORES,
  DEFAULT_WEIGHTS,
  URGENCY_SCORES,
  VALID_POLICIES,
  type AllocationConfig,
  type AllocationInput,
  type AllocationResult,
  type AllocationTotals,
  type AllocationWarning,
  type CropStage,
  type EngineError,
  type EngineResult,
  type FactorContribution,
  type FairnessMetrics,
  type PolicySnapshot,
  type PolicyType,
  type PolicyViolation,
  type PriorityWeights,
  type UrgencyLevel,
  type ValidationErrorCode,
  type VillageAllocationResult,
  type VillageInput,
} from './types.js';
