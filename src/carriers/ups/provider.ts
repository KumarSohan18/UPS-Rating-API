import type { RateProvider } from '../base/types';
import type { RateRequest, RateResponse } from '../../domain/rates';
import { CarrierError } from '../../errors';
import { rateRequestSchema } from '../../domain/rates';
import { UpsTokenManager } from './auth';
import { createUpsHttpClient } from './http';
import { buildUpsRateRequest, parseUpsRateResponse } from './rating';
import type { HttpClient } from './auth';

const CARRIER_ID = 'UPS';

export interface UpsProviderConfig {
  clientId: string;
  clientSecret: string;
  baseUrl: string;
  tokenUrl: string;
  ratingPath: string;
  timeoutMs: number;
  tokenCacheBufferMs: number;
  /** Optional: UPS header transactionSrc (default "testing"), max 512 chars */
  transactionSrc?: string;
}

/**
 * Creates HTTP client for OAuth only (no Bearer token). Used by UpsTokenManager.
 */
export function createOAuthHttpClient(timeoutMs: number): HttpClient {
  return {
    post: async (url: string, body: unknown, headers?: Record<string, string>) => {
      const axios = await import('axios');
      const res = await axios.default.post(url, body, {
        timeout: timeoutMs,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
        validateStatus: () => true,
      });
      return { status: res.status, data: res.data };
    },
  };
}

/** Optional: inject for tests to stub API calls without hitting UPS. */
export type ApiHttpClient = HttpClient;

export function createUpsRateProvider(
  config: UpsProviderConfig,
  oauthHttp: HttpClient,
  apiHttpOverride?: ApiHttpClient
): RateProvider {
  const tokenManager = new UpsTokenManager(
    {
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      tokenUrl: config.tokenUrl,
      cacheBufferMs: config.tokenCacheBufferMs,
    },
    oauthHttp
  );

  const apiClient = apiHttpOverride ?? createUpsHttpClient(
    {
      baseUrl: config.baseUrl,
      timeoutMs: config.timeoutMs,
      transactionSrc: config.transactionSrc,
    },
    () => tokenManager.getValidToken()
  );

  return {
    carrierId: CARRIER_ID,
    async getRates(request: RateRequest): Promise<RateResponse> {
      const parsed = rateRequestSchema.safeParse(request);
      if (!parsed.success) {
        throw new CarrierError({
          code: 'VALIDATION_ERROR',
          message: parsed.error.message,
          details: parsed.error.flatten(),
        });
      }
      const req = parsed.data;

      // Always acquire/reuse token via token manager (transparent refresh on expiry).
      // This ensures the auth lifecycle is exercised regardless of HTTP client implementation.
      const token = await tokenManager.getValidToken();

      const body = buildUpsRateRequest(req);
      const { status, data } = await apiClient.post(config.ratingPath, body, {
        Authorization: `Bearer ${token}`,
      });

      if (status !== 200) {
        const msg = typeof data === 'object' && data !== null && 'response' in (data as object)
          ? (data as { response?: { errors?: Array<{ message?: string }> } }).response?.errors?.[0]?.message
          : `UPS rating API returned ${status}`;
        throw new CarrierError({
          code: status === 401 ? 'AUTH_FAILURE' : status === 429 ? 'RATE_LIMITED' : 'CARRIER_ERROR',
          message: msg ?? `UPS API error ${status}`,
          carrier: CARRIER_ID,
          statusCode: status,
          details: data as Record<string, unknown>,
        });
      }

      try {
        const quotes = parseUpsRateResponse(data);
        return { quotes };
      } catch (e) {
        if (e instanceof CarrierError) throw e;
        throw new CarrierError({
          code: 'MALFORMED_RESPONSE',
          message: e instanceof Error ? e.message : 'Failed to parse UPS rate response',
          carrier: CARRIER_ID,
          cause: e instanceof Error ? e : undefined,
        });
      }
    },
  };
}
