import type { RateRequest, RateResponse } from '../domain/rates';
import { getRateProviders, getRateProvider } from '../carriers';
import { CarrierError } from '../errors';

/** Rate shop across all configured carriers (or a single carrier). */
export async function getRates(request: RateRequest, carrierId?: string): Promise<RateResponse> {
  const providers = getRateProviders();
  if (providers.size === 0) {
    throw new CarrierError({
      code: 'CARRIER_ERROR',
      message: 'No carriers configured. Set UPS_CLIENT_ID and UPS_CLIENT_SECRET (or add other carriers).',
    });
  }

  if (carrierId) {
    const provider = getRateProvider(carrierId);
    if (!provider) {
      throw new CarrierError({
        code: 'CARRIER_ERROR',
        message: `Unknown carrier: ${carrierId}. Available: ${[...providers.keys()].join(', ')}`,
      });
    }
    return provider.getRates(request);
  }

  const results = await Promise.allSettled([...providers.values()].map((p) => p.getRates(request)));
  const allQuotes: RateResponse['quotes'] = [];
  for (const result of results) {
    if (result.status === 'fulfilled') {
      allQuotes.push(...result.value.quotes);
    }
    // Rejected: log or aggregate errors; for simplicity we skip failed carriers and return what we got.
    // In production you might want to return partial results with errors per carrier.
  }
  return { quotes: allQuotes };
}
