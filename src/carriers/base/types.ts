import type { RateRequest, RateResponse } from '../../domain/rates';

/**
 * Carrier-agnostic interface for rate shopping.
 * Adding FedEx/USPS/DHL means implementing this interface; no changes to existing UPS code.
 */
export interface RateProvider {
  readonly carrierId: string;
  getRates(request: RateRequest): Promise<RateResponse>;
}

/**
 * Future operations follow the same pattern:
 * - LabelProvider: purchaseLabel(request: LabelRequest): Promise<LabelResponse>
 * - TrackingProvider: getTracking(trackingNumber: string): Promise<TrackingResponse>
 * - AddressValidator: validateAddress(address: Address): Promise<ValidationResponse>
 * Each carrier module implements the operations it supports.
 */
