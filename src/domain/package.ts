import { z } from 'zod';

/**
 * Normalized package dimensions and weight.
 * Weight in kg, dimensions in cm for internal consistency; adapters convert if carrier uses lb/in.
 */
export const packageSchema = z.object({
  weight: z.number().positive('Weight must be positive').finite(),
  weightUnit: z.enum(['kg', 'lb']).default('kg'),
  length: z.number().positive().finite().optional(),
  width: z.number().positive().finite().optional(),
  height: z.number().positive().finite().optional(),
  dimensionUnit: z.enum(['cm', 'in']).default('cm'),
});

export type Package = z.infer<typeof packageSchema>;
export const validatePackage = packageSchema.parse;
export const safeParsePackage = packageSchema.safeParse;
