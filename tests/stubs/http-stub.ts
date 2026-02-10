import type { HttpClient } from '../../src/carriers/ups/auth';
import { CarrierError } from '../../src/errors';

export type OAuthStubBehavior = {
  status: number;
  body: { access_token: string; expires_in: number };
};

export type ApiStubBehavior =
  | { type: 'success'; status: number; body: unknown }
  | { type: 'error'; status: number; body?: unknown }
  | { type: 'timeout' }
  | { type: 'malformed' };

/**
 * Stub OAuth client: returns configured token response.
 * Tracks call count so tests can assert token reuse / refresh behavior.
 */
export function createOAuthStub(behavior: OAuthStubBehavior): HttpClient & { callCount: number } {
  const stub: HttpClient & { callCount: number } = {
    callCount: 0,
    post: async () => {
      stub.callCount++;
      return { status: behavior.status, data: behavior.body };
    },
  };
  return stub;
}

/**
 * Stub API client: returns configured response or throws. Supports multiple calls (queue).
 */
export function createApiStub(behaviors: ApiStubBehavior[]): HttpClient {
  let index = 0;
  return {
    post: async (_url: string, _body: unknown) => {
      const b = behaviors[index++] ?? behaviors[behaviors.length - 1];
      if (b.type === 'timeout') {
        throw new CarrierError({ code: 'TIMEOUT', message: 'UPS request timed out', carrier: 'UPS' });
      }
      if (b.type === 'malformed') {
        return { status: 200, data: 'not json' };
      }
      if (b.type === 'error') {
        throw new CarrierError({
          code: b.status === 401 ? 'AUTH_FAILURE' : b.status === 429 ? 'RATE_LIMITED' : 'CARRIER_ERROR',
          message: `UPS API error ${b.status}`,
          carrier: 'UPS',
          statusCode: b.status,
          details: b.body as Record<string, unknown>,
        });
      }
      return { status: b.status, data: b.body };
    },
  };
}
