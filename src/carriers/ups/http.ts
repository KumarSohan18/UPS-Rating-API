import axios, { type AxiosInstance, type AxiosError } from 'axios';
import { CarrierError } from '../../errors';
import type { HttpClient } from './auth';

export interface UpsHttpConfig {
  baseUrl: string;
  timeoutMs: number;
  /** Optional: per UPS docs, identifier of client/source app (default "testing"), max 512 chars */
  transactionSrc?: string;
}

/**
 * Real HTTP client for UPS API. Injected into auth and rating so tests can stub it.
 */
export function createUpsHttpClient(config: UpsHttpConfig, getToken: () => Promise<string>): HttpClient {
  const instance: AxiosInstance = axios.create({
    baseURL: config.baseUrl,
    timeout: config.timeoutMs,
    headers: {
      'Content-Type': 'application/json',
      // UPS Rating API docs: transactionSrc = identifier of client/source app, default "testing"
      transactionSrc: config.transactionSrc ?? 'testing',
    },
  });

  instance.interceptors.request.use(async (req) => {
    const token = await getToken();
    req.headers.Authorization = `Bearer ${token}`;
    return req;
  });

  const wrap = async (url: string, body: unknown, extraHeaders?: Record<string, string>): Promise<{ status: number; data: unknown }> => {
    try {
      const res = await instance.post(url, body ?? {}, { headers: extraHeaders });
      return { status: res.status, data: res.data };
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const ax = err as AxiosError<unknown>;
        const status = ax.response?.status;
        const data = ax.response?.data;
        if (status === 401) throw new CarrierError({ code: 'AUTH_FAILURE', message: 'UPS authentication failed', carrier: 'UPS', statusCode: status, cause: err });
        if (status === 429) throw new CarrierError({ code: 'RATE_LIMITED', message: 'UPS rate limit exceeded', carrier: 'UPS', statusCode: status, cause: err });
        if (status && status >= 400)
          throw new CarrierError({
            code: 'CARRIER_ERROR',
            message: (typeof data === 'object' && data !== null && 'response' in (data as object) && typeof (data as { response?: { errors?: Array<{ message?: string }> } }).response?.errors?.[0]?.message === 'string')
              ? (data as { response: { errors: Array<{ message: string }> } }).response.errors[0].message
              : ax.message || `UPS API error ${status}`,
            carrier: 'UPS',
            statusCode: status,
            details: data as Record<string, unknown>,
            cause: err,
          });
        if (ax.code === 'ECONNABORTED')
          throw new CarrierError({ code: 'TIMEOUT', message: 'UPS request timed out', carrier: 'UPS', cause: err });
        throw new CarrierError({ code: 'NETWORK_ERROR', message: ax.message || 'Network error', carrier: 'UPS', cause: err });
      }
      throw err;
    }
  };

  return {
    post: (u: string, b: unknown, h?: Record<string, string>) => wrap(u, b, h),
  };
}
