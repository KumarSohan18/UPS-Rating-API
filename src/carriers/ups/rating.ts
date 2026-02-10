import type { RateRequest, RateQuote } from '../../domain/rates';
import type { Address } from '../../domain/address';
import type { Package } from '../../domain/package';
import { CarrierError } from '../../errors';
import type {
  UpsRateRequest,
  UpsShipment,
  UpsAddress,
  UpsPackage,
  UpsRateResponse,
  UpsRatedShipment,
} from './rating-types';

const CARRIER_ID = 'UPS';

function toUpsAddress(addr: Address): UpsAddress {
  const lines = [addr.line1, addr.line2, addr.line3].filter(Boolean) as string[];
  return {
    AddressLine: lines.length ? lines : undefined,
    City: addr.city,
    StateProvinceCode: addr.stateProvinceCode,
    PostalCode: addr.postalCode,
    CountryCode: addr.countryCode,
  };
}

function toUpsPackage(pkg: Package): UpsPackage {
  const weight = pkg.weightUnit === 'lb' ? pkg.weight : pkg.weight;
  const weightCode = pkg.weightUnit === 'lb' ? 'LBS' : 'KGS';
  const result: UpsPackage = {
    PackageWeight: { Weight: String(weight), Unit: { Code: weightCode } },
  };
  if (pkg.length != null && pkg.width != null && pkg.height != null) {
    const dimUnit = pkg.dimensionUnit === 'in' ? 'IN' : 'CM';
    result.Dimensions = {
      Length: String(pkg.length),
      Width: String(pkg.width),
      Height: String(pkg.height),
      Unit: { Code: dimUnit },
    };
  }
  return result;
}

/**
 * Build UPS Rating API request body from our domain RateRequest.
 * API path is POST /rating/{version}/Shop (requestoption=Shop in path per UPS docs).
 * Body: RateRequest with Request and Shipment.
 */
export function buildUpsRateRequest(request: RateRequest): UpsRateRequest {
  const origin = request.origin.address;
  const dest = request.destination.address;
  const packages = request.packages.map(toUpsPackage);
  const singlePackage = packages.length === 1 ? packages[0] : packages;

  const shipment: UpsShipment = {
    Shipper: { Address: toUpsAddress(origin) },
    ShipTo: { Address: toUpsAddress(dest) },
    Package: singlePackage,
  };
  if (request.serviceLevel) {
    shipment.Service = { Code: request.serviceLevel };
  }

  return {
    RateRequest: {
      Request: {},
      Shipment: shipment,
    },
  };
}

function getCharges(rated: UpsRatedShipment): { amount: number; currency: string } {
  const total = rated.TotalCharges ?? rated.TransportationCharges;
  if (!total?.MonetaryValue) {
    return { amount: 0, currency: 'USD' };
  }
  const amount = parseFloat(total.MonetaryValue);
  const currency = total.CurrencyCode ?? 'USD';
  return { amount: Number.isFinite(amount) ? amount : 0, currency };
}

function getTransitDays(rated: UpsRatedShipment): number | undefined {
  const days = rated.GuaranteedDelivery?.BusinessDaysInTransit;
  if (days == null) return undefined;
  const n = parseInt(String(days), 10);
  return Number.isFinite(n) ? n : undefined;
}

/** Parse UPS RateResponse into our normalized RateQuote[]. */
export function parseUpsRateResponse(body: unknown): RateQuote[] {
  if (body == null || typeof body !== 'object') {
    throw new CarrierError({
      code: 'MALFORMED_RESPONSE',
      message: 'UPS rate response was not an object',
      carrier: CARRIER_ID,
    });
  }

  const res = body as UpsRateResponse;
  if (res.Fault?.detail?.Errors?.ErrorDetail) {
    const err = res.Fault.detail.Errors.ErrorDetail[0];
    const msg = err?.PrimaryErrorCode?.Description ?? 'UPS API fault';
    throw new CarrierError({
      code: 'CARRIER_ERROR',
      message: msg,
      carrier: CARRIER_ID,
      details: res.Fault as unknown as Record<string, unknown>,
    });
  }

  const rateResponse = res.RateResponse;
  if (!rateResponse?.RatedShipment) {
    return [];
  }

  const list = Array.isArray(rateResponse.RatedShipment)
    ? rateResponse.RatedShipment
    : [rateResponse.RatedShipment];

  const quotes: RateQuote[] = list.map((rated) => {
    const { amount, currency } = getCharges(rated);
    const serviceCode = rated.Service?.Code ?? 'UNKNOWN';
    const serviceName = rated.Service?.Name ?? serviceCode;
    return {
      carrier: CARRIER_ID,
      serviceCode,
      serviceName,
      amount,
      currency,
      estimatedDays: getTransitDays(rated),
    };
  });

  return quotes;
}
