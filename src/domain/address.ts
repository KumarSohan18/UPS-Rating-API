import { z } from 'zod';

/**
 * Normalized address used across all carriers.
 * Callers use this; carrier adapters map to/from carrier-specific shapes.
 */
export const addressSchema = z.object({
  line1: z.string().min(1, 'Address line 1 is required').max(35),
  line2: z.string().max(35).optional(),
  line3: z.string().max(35).optional(),
  city: z.string().min(1, 'City is required').max(30),
  stateProvinceCode: z.string().max(3).optional(),
  postalCode: z.string().min(1, 'Postal code is required').max(9),
  countryCode: z.string().length(2, 'Country code must be 2 characters (ISO 3166-1 alpha-2)'),
});

export type Address = z.infer<typeof addressSchema>;
export const validateAddress = addressSchema.parse;
export const safeParseAddress = addressSchema.safeParse;
