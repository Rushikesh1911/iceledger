import { z } from 'zod';

export const cropStageSchema = z.enum([
  'Maturity',
  'Establishment',
  'Vegetative',
  'Flowering',
]);

export const urgencySchema = z.enum(['Low', 'Medium', 'High', 'Critical']);

export const policySchema = z.enum(['fcfs', 'equal', 'iceledger']);

export const weightsSchema = z
  .object({
    entitlement: z.number().finite().min(0).max(1),
    cropStage: z.number().finite().min(0).max(1),
    urgency: z.number().finite().min(0).max(1),
    area: z.number().finite().min(0).max(1),
    fairness: z.number().finite().min(0).max(1),
  })
  .refine(
    (w) => {
      const sum = w.entitlement + w.cropStage + w.urgency + w.area + w.fairness;
      return sum === 0 || Math.abs(sum - 1) <= 1e-6;
    },
    { message: 'Priority weights must sum to 1.0 (or all be 0 for equal fallback).' }
  );

export const allocationConfigSchema = z.object({
  weights: weightsSchema.optional(),
  entitlementsAreHard: z.boolean().optional(),
});

export const updateRequestSchema = z
  .object({
    crop: z.string().trim().min(1).max(60).optional(),
    cropStage: cropStageSchema.optional(),
    areaHa: z.number().finite().min(0).max(10000).optional(),
    urgency: urgencySchema.optional(),
    requested: z.number().int().min(0).max(10_000_000).optional(),
    minimum: z.number().int().min(0).max(10_000_000).optional(),
    entitlement: z.number().int().min(0).max(10_000_000).optional(),
    previousFulfilment: z.number().finite().min(0).max(1).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update.',
  });

export const runAllocationBodySchema = z.object({
  policy: policySchema.default('iceledger'),
  availableWaterOverride: z.number().int().min(0).max(100_000_000).optional(),
  persist: z.boolean().default(true),
  config: allocationConfigSchema.optional(),
  label: z.string().trim().max(120).optional(),
});

export const compareBodySchema = z.object({
  availableWaterOverride: z.number().int().min(0).max(100_000_000).optional(),
  persist: z.boolean().default(false),
  config: allocationConfigSchema.optional(),
  label: z.string().trim().max(120).optional(),
});

export const approveRunSchema = z.object({
  approvedBy: z.string().trim().max(80).optional(),
});

export const seasonBodySchema = z.object({
  policy: policySchema.default('iceledger'),
  tranches: z.array(z.number().int().min(0).max(10_000_000)).min(1).max(26).optional(),
  weekOverrides: z
    .record(z.string().regex(/^\d+$/), z.number().int().min(0).max(10_000_000))
    .optional(),
  config: allocationConfigSchema.optional(),
});

export type UpdateRequestPayload = z.infer<typeof updateRequestSchema>;
export type RunAllocationBody = z.infer<typeof runAllocationBodySchema>;
export type CompareBody = z.infer<typeof compareBodySchema>;
export type SeasonBody = z.infer<typeof seasonBodySchema>;
