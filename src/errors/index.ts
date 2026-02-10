/**
 * Structured errors returned to callers.
 * No swallowed exceptions; every failure path produces a known error type.
 */

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_FAILURE'
  | 'RATE_LIMITED'
  | 'CARRIER_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'MALFORMED_RESPONSE'
  | 'UNKNOWN';

export interface CarrierErrorOptions {
  code: ErrorCode;
  message: string;
  carrier?: string;
  statusCode?: number;
  details?: Record<string, unknown>;
  cause?: Error;
}

export class CarrierError extends Error {
  readonly code: ErrorCode;
  readonly carrier?: string;
  readonly statusCode?: number;
  readonly details?: Record<string, unknown>;
  readonly cause?: Error;

  constructor(options: CarrierErrorOptions) {
    super(options.message);
    this.name = 'CarrierError';
    this.code = options.code;
    this.carrier = options.carrier;
    this.statusCode = options.statusCode;
    this.details = options.details;
    this.cause = options.cause;
    Object.setPrototypeOf(this, CarrierError.prototype);
  }

  /** Serialize for API responses. */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      carrier: this.carrier,
      statusCode: this.statusCode,
      details: this.details,
    };
  }
}

export function isCarrierError(e: unknown): e is CarrierError {
  return e instanceof CarrierError;
}
