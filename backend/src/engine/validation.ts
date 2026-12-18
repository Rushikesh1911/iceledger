import {
  type AllocationInput,
  type AllocationWarning,
  type EngineError,
  type PriorityWeights,
  DEFAULT_WEIGHTS,
  VALID_POLICIES,
} from './types.js';

export type ValidationOutcome =
  | {
      ok: true;
      warnings: AllocationWarning[];
      weights: PriorityWeights;
      entitlementsAreHard: boolean;
    }
  | { ok: false; error: EngineError };

function checkNonNegativeInteger(
  value: number,
  field: string,
  villageId?: string
): EngineError | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return {
      code: 'INVALID_NUMBER',
      message: `${field} must be a finite number`,
      field,
      villageId,
    };
  }
  if (value < 0) {
    return {
      code: 'NEGATIVE_VALUE',
      message: `${field} cannot be negative (received ${value})`,
      field,
      villageId,
    };
  }
  if (!Number.isInteger(value)) {
    return {
      code: 'NON_INTEGER',
      message: `${field} must be an integer number of litres (received ${value})`,
      field,
      villageId,
    };
  }
  return null;
}

export function validateAllocationInput(input: AllocationInput): ValidationOutcome {
  const warnings: AllocationWarning[] = [];

  if (!VALID_POLICIES.includes(input.policy)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_POLICY',
        message: `Unsupported policy: ${String(input.policy)}`,
        field: 'policy',
      },
    };
  }

  const availErr = checkNonNegativeInteger(input.availableWater, 'availableWater');
  if (availErr) return { ok: false, error: availErr };

  if (!Array.isArray(input.villages) || input.villages.length === 0) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_VILLAGES',
        message: 'At least one village request is required',
        field: 'villages',
      },
    };
  }

  const seenIds = new Set<string>();
  let totalRequested = 0;

  for (const v of input.villages) {
    if (!v.id || typeof v.id !== 'string') {
      return {
        ok: false,
        error: {
          code: 'INVALID_NUMBER',
          message: 'Each village must have a non-empty string id',
          field: 'id',
        },
      };
    }

    if (seenIds.has(v.id)) {
      return {
        ok: false,
        error: {
          code: 'DUPLICATE_VILLAGE_ID',
          message: `Duplicate village id "${v.id}"`,
          field: 'id',
          villageId: v.id,
        },
      };
    }
    seenIds.add(v.id);

    const reqErr = checkNonNegativeInteger(v.requested, 'requested', v.id);
    if (reqErr) return { ok: false, error: reqErr };

    const minErr = checkNonNegativeInteger(v.minimum, 'minimum', v.id);
    if (minErr) return { ok: false, error: minErr };

    const entErr = checkNonNegativeInteger(v.entitlement, 'entitlement', v.id);
    if (entErr) return { ok: false, error: entErr };

    if (v.minimum > v.requested) {
      return {
        ok: false,
        error: {
          code: 'MINIMUM_EXCEEDS_REQUEST',
          message: `Village ${v.id}: minimum (${v.minimum} L) cannot exceed request (${v.requested} L)`,
          field: 'minimum',
          villageId: v.id,
        },
      };
    }

    // Per addendum: entitlement > request is NOT an error; cap at request and warn.
    if (v.entitlement > v.requested) {
      warnings.push({
        code: 'ENTITLEMENT_CAPPED_AT_REQUEST',
        villageId: v.id,
        message: `Village ${v.id}: entitlement (${v.entitlement.toLocaleString('en-US')} L) exceeds request (${v.requested.toLocaleString('en-US')} L) and was capped at the requested amount.`,
      });
    }

    if (
      typeof v.previousFulfilment !== 'number' ||
      !Number.isFinite(v.previousFulfilment) ||
      v.previousFulfilment < 0 ||
      v.previousFulfilment > 1
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_PREVIOUS_FULFILMENT',
          message: `Village ${v.id}: previousFulfilment must be between 0 and 1`,
          field: 'previousFulfilment',
          villageId: v.id,
        },
      };
    }

    if (typeof v.areaHa !== 'number' || !Number.isFinite(v.areaHa) || v.areaHa < 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_AREA',
          message: `Village ${v.id}: areaHa must be a non-negative finite number`,
          field: 'areaHa',
          villageId: v.id,
        },
      };
    }

    totalRequested += v.requested;
  }

  const weights: PriorityWeights = input.config?.weights
    ? { ...input.config.weights }
    : { ...DEFAULT_WEIGHTS };

  const weightKeys: Array<keyof PriorityWeights> = [
    'entitlement',
    'cropStage',
    'urgency',
    'area',
    'fairness',
  ];

  let weightSum = 0;
  for (const key of weightKeys) {
    const w = weights[key];
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_WEIGHTS',
          message: `Weight "${key}" must be a non-negative finite number`,
          field: `weights.${key}`,
        },
      };
    }
    weightSum += w;
  }

  if (weightSum === 0) {
    warnings.push({
      code: 'ALL_ZERO_WEIGHTS',
      message: 'All priority weights are zero; equal weighting fallback applied for proportional splits.',
    });
  } else if (Math.abs(weightSum - 1) > 1e-6) {
    return {
      ok: false,
      error: {
        code: 'INVALID_WEIGHTS',
        message: `Priority weights must sum to 1.0 (received ${weightSum.toFixed(6)})`,
        field: 'weights',
      },
    };
  }

  if (totalRequested === 0) {
    warnings.push({
      code: 'ZERO_TOTAL_DEMAND',
      message: 'Total requested water across all villages is 0 L; all allocations are 0 L.',
    });
  }

  const entitlementsAreHard =
    typeof input.config?.entitlementsAreHard === 'boolean'
      ? input.config.entitlementsAreHard
      : true;

  return { ok: true, warnings, weights, entitlementsAreHard };
}
