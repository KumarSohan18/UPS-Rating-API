import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.string().transform(Number).pipe(z.number().min(1).max(65535)).default('3000'),

  /** UPS API (required when using UPS carrier) */
  UPS_CLIENT_ID: z.string().optional(),
  UPS_CLIENT_SECRET: z.string().optional(),
  UPS_BASE_URL: z.string().url().optional().default('https://onlinetools.ups.com'),
  UPS_OAUTH_URL: z.string().url().optional(),
  /** Rating API path version per UPS docs: e.g. v2409 (path becomes /rating/v2409/Shop) */
  UPS_RATING_VERSION: z.string().min(1).max(10).optional().default('v2409'),
  /** Optional: UPS header transactionSrc (default "testing"), max 512 chars */
  UPS_TRANSACTION_SRC: z.string().max(512).optional(),

  /** Timeouts in ms */
  HTTP_TIMEOUT_MS: z.string().transform(Number).pipe(z.number().positive()).default('15000'),
  UPS_TOKEN_CACHE_BUFFER_MS: z.string().transform(Number).pipe(z.number().nonnegative()).default('60000'),
});

const raw = {
  NODE_ENV: process.env.NODE_ENV,
  PORT: process.env.PORT,
  UPS_CLIENT_ID: process.env.UPS_CLIENT_ID,
  UPS_CLIENT_SECRET: process.env.UPS_CLIENT_SECRET,
  UPS_BASE_URL: process.env.UPS_BASE_URL,
  UPS_OAUTH_URL: process.env.UPS_OAUTH_URL,
  UPS_RATING_VERSION: process.env.UPS_RATING_VERSION,
  UPS_TRANSACTION_SRC: process.env.UPS_TRANSACTION_SRC,
  HTTP_TIMEOUT_MS: process.env.HTTP_TIMEOUT_MS,
  UPS_TOKEN_CACHE_BUFFER_MS: process.env.UPS_TOKEN_CACHE_BUFFER_MS,
};

export type Config = z.infer<typeof configSchema>;

let cached: Config | null = null;

/** Get validated config. Throws if required env is missing when needed. */
export function getConfig(): Config {
  if (cached) return cached;
  cached = configSchema.parse(raw);
  return cached;
}

/** Reset cached config (for tests). */
export function resetConfig(): void {
  cached = null;
}
