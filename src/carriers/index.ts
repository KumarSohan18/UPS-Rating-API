import type { RateProvider } from './base/types';
import { createUpsRateProvider, createOAuthHttpClient } from './ups/provider';
import { getConfig } from '../config';

let cachedProviders: Map<string, RateProvider> | null = null;

/** Get all configured rate providers. Extensible: add FedEx/USPS by registering here. */
export function getRateProviders(): Map<string, RateProvider> {
  if (cachedProviders) return cachedProviders;
  cachedProviders = new Map();
  const config = getConfig();

  if (config.UPS_CLIENT_ID && config.UPS_CLIENT_SECRET) {
    const baseUrl = config.UPS_BASE_URL ?? 'https://onlinetools.ups.com';
    const tokenUrl = config.UPS_OAUTH_URL ?? `${baseUrl.replace(/\/$/, '')}/security/v1/oauth/token`;
    const version = config.UPS_RATING_VERSION ?? 'v2409';
    // UPS Rating API: POST /rating/{version}/{requestoption} — Shop = rate shop all products
    const ratingPath = `/rating/${version}/Shop`;
    const provider = createUpsRateProvider(
      {
        clientId: config.UPS_CLIENT_ID,
        clientSecret: config.UPS_CLIENT_SECRET,
        baseUrl,
        tokenUrl,
        ratingPath,
        timeoutMs: config.HTTP_TIMEOUT_MS,
        tokenCacheBufferMs: config.UPS_TOKEN_CACHE_BUFFER_MS,
        transactionSrc: config.UPS_TRANSACTION_SRC,
      },
      createOAuthHttpClient(config.HTTP_TIMEOUT_MS)
    );
    cachedProviders.set(provider.carrierId, provider);
  }

  return cachedProviders;
}

/** Get a single provider by carrier id. */
export function getRateProvider(carrierId: string): RateProvider | undefined {
  return getRateProviders().get(carrierId);
}

/** Reset cached providers (for tests). */
export function resetRateProviders(): void {
  cachedProviders = null;
}
