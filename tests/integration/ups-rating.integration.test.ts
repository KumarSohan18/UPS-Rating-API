/**
 * Integration tests: UPS rate provider with stubbed HTTP.
 * Verifies request building, response parsing, auth lifecycle, and error handling.
 */

import { createUpsRateProvider } from '../../src/carriers/ups/provider';
import { createApiStub, createOAuthStub } from '../stubs/http-stub';
import { upsRateSuccess, upsRateSingleService, upsFaultResponse, upsRateEmpty } from '../fixtures/ups-responses';
import { CarrierError, isCarrierError } from '../../src/errors';
import { buildUpsRateRequest, parseUpsRateResponse } from '../../src/carriers/ups/rating';
import type { RateRequest } from '../../src/domain/rates';

const baseConfig = {
  clientId: 'test-client',
  clientSecret: 'test-secret',
  baseUrl: 'https://onlinetools.ups.com',
  tokenUrl: 'https://onlinetools.ups.com/security/v1/oauth/token',
  ratingPath: '/api/rating/v1/Shop',
  timeoutMs: 10000,
  tokenCacheBufferMs: 60000,
};

const validRequest: RateRequest = {
  origin: {
    address: {
      line1: '123 Origin St',
      city: 'Atlanta',
      postalCode: '30301',
      countryCode: 'US',
      stateProvinceCode: 'GA',
    },
  },
  destination: {
    address: {
      line1: '456 Dest Ave',
      city: 'New York',
      postalCode: '10001',
      countryCode: 'US',
      stateProvinceCode: 'NY',
    },
  },
  packages: [{ weight: 2.5, weightUnit: 'kg', length: 20, width: 15, height: 10, dimensionUnit: 'cm' }],
};

describe('UPS Rating – request building', () => {
  it('builds correct UPS request from domain RateRequest', () => {
    const body = buildUpsRateRequest(validRequest);
    expect(body.RateRequest).toBeDefined();
    expect(body.RateRequest!.Request).toBeDefined();
    expect(body.RateRequest!.Shipment).toBeDefined();
    const ship = body.RateRequest!.Shipment;
    expect(ship.Shipper.Address.City).toBe('Atlanta');
    expect(ship.Shipper.Address.PostalCode).toBe('30301');
    expect(ship.ShipTo.Address.City).toBe('New York');
    const pkg = Array.isArray(ship.Package) ? ship.Package[0] : ship.Package;
    expect(pkg.PackageWeight.Weight).toBe('2.5');
    expect(pkg.PackageWeight.Unit.Code).toBe('KGS');
    expect(pkg.Dimensions).toBeDefined();
    expect(pkg.Dimensions!.Length).toBe('20');
    expect(pkg.Dimensions!.Unit.Code).toBe('CM');
  });

  it('includes service level when provided', () => {
    const withService = buildUpsRateRequest({ ...validRequest, serviceLevel: '03' });
    expect(withService.RateRequest!.Shipment.Service).toEqual({ Code: '03' });
  });

  it('uses LBS and IN when units are lb/in', () => {
    const req: RateRequest = {
      ...validRequest,
      packages: [{ weight: 5, weightUnit: 'lb', length: 10, width: 8, height: 6, dimensionUnit: 'in' }],
    };
    const body = buildUpsRateRequest(req);
    const pkg = Array.isArray(body.RateRequest!.Shipment.Package)
      ? body.RateRequest!.Shipment.Package[0]
      : body.RateRequest!.Shipment.Package;
    expect(pkg.PackageWeight.Unit.Code).toBe('LBS');
    expect(pkg.Dimensions!.Unit.Code).toBe('IN');
  });
});

describe('UPS Rating – response parsing', () => {
  it('parses successful multi-service response into normalized quotes', () => {
    const quotes = parseUpsRateResponse(upsRateSuccess);
    expect(quotes).toHaveLength(2);
    expect(quotes[0]).toMatchObject({
      carrier: 'UPS',
      serviceCode: '03',
      serviceName: 'Ground',
      amount: 12.45,
      currency: 'USD',
      estimatedDays: 3,
    });
    expect(quotes[1]).toMatchObject({
      carrier: 'UPS',
      serviceCode: '07',
      serviceName: 'Express',
      amount: 28.9,
      estimatedDays: 1,
    });
  });

  it('parses single RatedShipment (object not array)', () => {
    const quotes = parseUpsRateResponse(upsRateSingleService);
    expect(quotes).toHaveLength(1);
    expect(quotes[0].serviceCode).toBe('03');
    expect(quotes[0].amount).toBe(9.99);
  });

  it('returns empty array when no RatedShipment', () => {
    const quotes = parseUpsRateResponse(upsRateEmpty);
    expect(quotes).toEqual([]);
  });

  it('throws CarrierError on Fault response', () => {
    expect(() => parseUpsRateResponse(upsFaultResponse)).toThrow(CarrierError);
    try {
      parseUpsRateResponse(upsFaultResponse);
    } catch (e) {
      expect(isCarrierError(e)).toBe(true);
      expect((e as CarrierError).code).toBe('CARRIER_ERROR');
      expect((e as CarrierError).message).toContain('postal code');
    }
  });

  it('throws on malformed response (non-object)', () => {
    expect(() => parseUpsRateResponse(null)).toThrow(CarrierError);
    expect(() => parseUpsRateResponse('not json')).toThrow(CarrierError);
  });
});

describe('UPS Rating – auth token lifecycle', () => {
  it('acquires token and returns rates on first call', async () => {
    const oauthStub = createOAuthStub({
      status: 200,
      body: { access_token: 'fake-token', expires_in: 3600 },
    });
    const apiStub = createApiStub([{ type: 'success', status: 200, body: upsRateSuccess }]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    const result = await provider.getRates(validRequest);
    expect(result.quotes).toHaveLength(2);
    expect(oauthStub.callCount).toBe(1);
  });

  it('reuses cached token on second call — OAuth called only once', async () => {
    const oauthStub = createOAuthStub({
      status: 200,
      body: { access_token: 'fake-token-2', expires_in: 3600 },
    });
    const apiStub = createApiStub([
      { type: 'success', status: 200, body: upsRateSuccess },
      { type: 'success', status: 200, body: upsRateSingleService },
    ]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    await provider.getRates(validRequest);
    const second = await provider.getRates(validRequest);
    expect(second.quotes).toHaveLength(1);
    // Token was cached after first call, so OAuth should only be called once
    expect(oauthStub.callCount).toBe(1);
  });

  it('refreshes token after expiry — OAuth called again', async () => {
    jest.useFakeTimers();
    try {
      const oauthStub = createOAuthStub({
        status: 200,
        // Short-lived token: 2 seconds, with 0ms buffer in config below
        body: { access_token: 'short-lived-token', expires_in: 2 },
      });
      const apiStub = createApiStub([
        { type: 'success', status: 200, body: upsRateSuccess },
        { type: 'success', status: 200, body: upsRateSingleService },
      ]);
      // Use 0ms cache buffer so expiry is exactly 2s from acquisition
      const provider = createUpsRateProvider(
        { ...baseConfig, tokenCacheBufferMs: 0 },
        oauthStub,
        apiStub
      );

      // First call: acquires token
      await provider.getRates(validRequest);
      expect(oauthStub.callCount).toBe(1);

      // Advance time past the 2-second token expiry
      jest.advanceTimersByTime(3000);

      // Second call: token expired, must re-acquire
      const second = await provider.getRates(validRequest);
      expect(second.quotes).toHaveLength(1);
      expect(oauthStub.callCount).toBe(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('throws on OAuth failure', async () => {
    const oauthStub = createOAuthStub({
      status: 401,
      body: { access_token: '', expires_in: 0 },
    });
    const apiStub = createApiStub([]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    await expect(provider.getRates(validRequest)).rejects.toThrow();
    expect(oauthStub.callCount).toBe(1);
  });
});

describe('UPS Rating – error handling', () => {
  it('returns structured error for 4xx API response', async () => {
    const oauthStub = createOAuthStub({ status: 200, body: { access_token: 't', expires_in: 3600 } });
    const apiStub = createApiStub([{ type: 'error', status: 400, body: { response: { errors: [{ message: 'Bad request' }] } } }]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    await expect(provider.getRates(validRequest)).rejects.toMatchObject({
      code: 'CARRIER_ERROR',
      carrier: 'UPS',
      statusCode: 400,
    });
  });

  it('returns structured error for 401 from API', async () => {
    const oauthStub = createOAuthStub({ status: 200, body: { access_token: 't', expires_in: 3600 } });
    const apiStub = createApiStub([{ type: 'error', status: 401 }]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    await expect(provider.getRates(validRequest)).rejects.toMatchObject({
      code: 'AUTH_FAILURE',
      statusCode: 401,
    });
  });

  it('returns structured error for 429 rate limit', async () => {
    const oauthStub = createOAuthStub({ status: 200, body: { access_token: 't', expires_in: 3600 } });
    const apiStub = createApiStub([{ type: 'error', status: 429 }]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    await expect(provider.getRates(validRequest)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      statusCode: 429,
    });
  });

  it('returns structured error for 5xx server error', async () => {
    const oauthStub = createOAuthStub({ status: 200, body: { access_token: 't', expires_in: 3600 } });
    const apiStub = createApiStub([{ type: 'error', status: 503, body: { message: 'Service Unavailable' } }]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    await expect(provider.getRates(validRequest)).rejects.toMatchObject({
      code: 'CARRIER_ERROR',
      carrier: 'UPS',
      statusCode: 503,
    });
  });

  it('returns structured error for timeout', async () => {
    const oauthStub = createOAuthStub({ status: 200, body: { access_token: 't', expires_in: 3600 } });
    const apiStub = createApiStub([{ type: 'timeout' }]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    await expect(provider.getRates(validRequest)).rejects.toMatchObject({
      code: 'TIMEOUT',
      carrier: 'UPS',
    });
  });

  it('returns structured error for malformed JSON response', async () => {
    const oauthStub = createOAuthStub({ status: 200, body: { access_token: 't', expires_in: 3600 } });
    const apiStub = createApiStub([{ type: 'malformed' }]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    await expect(provider.getRates(validRequest)).rejects.toMatchObject({
      code: 'MALFORMED_RESPONSE',
      carrier: 'UPS',
    });
  });

  it('throws VALIDATION_ERROR for invalid request', async () => {
    const oauthStub = createOAuthStub({ status: 200, body: { access_token: 't', expires_in: 3600 } });
    const apiStub = createApiStub([{ type: 'success', status: 200, body: upsRateSuccess }]);
    const provider = createUpsRateProvider(baseConfig, oauthStub, apiStub);

    const badRequest = { ...validRequest, packages: [] } as unknown as RateRequest;
    await expect(provider.getRates(badRequest)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });
});
