import { z } from 'zod';
import { addressSchema } from './address';
import { packageSchema } from './package';

/**
 * Carrier-agnostic rate request.
 * Origin, destination, package(s), and optional service level filter.
 */
const rateRequestSchemaInternal = z.object({
  origin: z.object({
    address: addressSchema,
  }),
  destination: z.object({
    address: addressSchema,
  }),
  packages: z.array(packageSchema).min(1, 'At least one package is required'),
  /** Optional: restrict to a single service level (e.g. "ground", "express") */
  serviceLevel: z.string().max(50).optional(),
});

export type RateRequest = z.infer<typeof rateRequestSchemaInternal>;

/**
 * Single rate quote returned to the caller — normalized across carriers.
 */
export const rateQuoteSchema = z.object({
  carrier: z.string(),
  serviceCode: z.string(),
  serviceName: z.string(),
  amount: z.number().nonnegative(),
  currency: z.string().length(3).default('USD'),
  estimatedDays: z.number().int().nonnegative().optional(),
});

export type RateQuote = z.infer<typeof rateQuoteSchema>;

/**
 * Result of a rate shop: list of quotes (or empty if no services available).
 */
export type RateResponse = {
  quotes: RateQuote[];
};

export const rateRequestSchema = rateRequestSchemaInternal;

/** Validates rate request shape. */
export function validateRateRequest(req: unknown): RateRequest {
  return rateRequestSchemaInternal.parse(req) as RateRequest;
}
