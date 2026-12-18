import type {
  FactorContribution,
  PolicyType,
  VillageInput,
} from './types.js';

function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function pct(allocated: number, requested: number): number {
  if (requested <= 0) return 100;
  return Math.round((allocated / requested) * 100);
}

export interface ExplanationParams {
  policy: PolicyType;
  village: VillageInput;
  allocated: number;
  floor: number;
  floorAllocated: number;
  extraAllocated: number;
  effectiveEntitlement: number;
  entitlementsAreHard: boolean;
  shortageMode: boolean;
  priorityScore: number | null;
  topFactors: FactorContribution[];
  orderRank?: number;
  totalSupplyExhausted?: boolean;
}

export function buildExplanation(params: ExplanationParams): string {
  const {
    policy,
    village,
    allocated,
    floor,
    floorAllocated,
    extraAllocated,
    effectiveEntitlement,
    entitlementsAreHard,
    shortageMode,
    priorityScore,
    topFactors,
    orderRank,
  } = params;

  const unmet = Math.max(0, village.requested - allocated);
  const percent = pct(allocated, village.requested);

  if (village.requested === 0) {
    return `${village.name} requested 0 L and received 0 L (no active demand).`;
  }

  if (policy === 'fcfs') {
    const positionText =
      orderRank !== undefined ? `Served #${orderRank} by submission order. ` : '';
    const outcomeText =
      unmet === 0
        ? 'Full request met before supply ran out.'
        : allocated === 0
          ? `Remaining unmet demand: ${fmt(unmet)} L because reservoir supply was exhausted by earlier requests.`
          : `Remaining unmet demand: ${fmt(unmet)} L because supply ran out mid-request.`;
    return `${village.name} received ${fmt(allocated)} L (${percent}% of request). ${positionText}${outcomeText}`;
  }

  if (policy === 'equal') {
    const outcomeText =
      unmet === 0
        ? 'Full request satisfied within the equal-share distribution.'
        : `Remaining unmet demand: ${fmt(unmet)} L; equal sharing does not account for urgency, crop stage, or entitlements.`;
    return `${village.name} received ${fmt(allocated)} L (${percent}% of request) under equal water-filling split. ${outcomeText}`;
  }

  // IceLedger policy explanation (deterministic, built strictly from computed numbers)
  const parts: string[] = [
    `${village.name} received ${fmt(allocated)} L (${percent}% of request).`,
  ];

  if (floor > 0) {
    const floorBasis =
      entitlementsAreHard && effectiveEntitlement > village.minimum
        ? `its entitlement (${fmt(effectiveEntitlement)} L)`
        : entitlementsAreHard && effectiveEntitlement === village.minimum && effectiveEntitlement > 0
          ? `its minimum and entitlement`
          : `its minimum requirement (${fmt(village.minimum)} L)`;

    if (shortageMode && floorAllocated < floor) {
      parts.push(
        `SHORTAGE MODE: floor of ${fmt(floor)} L (${floorBasis}) could only be funded to ${fmt(floorAllocated)} L (shortfall ${fmt(floor - floorAllocated)} L).`
      );
    } else {
      parts.push(`Floor of ${fmt(floor)} L secured by ${floorBasis}.`);
    }
  } else {
    parts.push('No hard floor applied for this village.');
  }

  if (extraAllocated > 0 && priorityScore !== null) {
    const factorSummary =
      topFactors.length >= 2
        ? `${topFactors[0]!.label} (${topFactors[0]!.detail}) and ${topFactors[1]!.label} (${topFactors[1]!.detail})`
        : topFactors.length === 1
          ? `${topFactors[0]!.label} (${topFactors[0]!.detail})`
          : 'equal fallback weights';
    parts.push(
      `Extra ${fmt(extraAllocated)} L weighted by priority ${priorityScore.toFixed(2)}, driven mainly by ${factorSummary}.`
    );
  } else if (unmet > 0 && priorityScore !== null && !shortageMode) {
    parts.push(
      `No extra water remained above guaranteed floors (priority score ${priorityScore.toFixed(2)}).`
    );
  }

  if (unmet === 0) {
    parts.push('Full request satisfied.');
  } else {
    parts.push(`Remaining unmet demand: ${fmt(unmet)} L due to limited supply.`);
  }

  return parts.join(' ');
}
