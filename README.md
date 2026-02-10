# Carrier Integration Service

A TypeScript/Node.js carrier integration module that wraps the **UPS Rating API** for shipping rates. Built for Cybership's take-home assessment: production-style design, extensible to more carriers and operations, with strong typing, validation, and integration tests.

## Design Decisions

### Architecture & Extensibility

- **Carrier-agnostic domain**: Callers work with normalized types (`Address`, `Package`, `RateRequest`, `RateQuote`). Carrier-specific request/response shapes live only inside each adapter.
- **`RateProvider` interface**: Each carrier implements `getRates(request: RateRequest): Promise<RateResponse>`. Adding FedEx/USPS/DHL means implementing this interface in a new module; no changes to existing UPS code.
- **Operation pattern**: The same pattern can be reused for labels, tracking, and address validation (e.g. `LabelProvider`, `TrackingProvider`). Each carrier module implements only the operations it supports.
- **Provider registry**: `getRateProviders()` returns a map of configured carriers. Configuration (env vars) decides which carriers are registered; adding a new carrier is a new adapter + registration in the registry.

### Types & Domain Modeling

- **Zod** for runtime validation and TypeScript types. Domain schemas: `addressSchema`, `packageSchema`, `rateRequestSchema`, `rateQuoteSchema`. Input is validated before any external call.
- **Internal vs external**: UPS-specific types (`UpsRateRequest`, `UpsRateResponse`, etc.) live under `src/carriers/ups/rating-types.ts`. Callers never see them; mappers in `rating.ts` convert to/from domain types.

### Authentication (UPS OAuth 2.0)

- **`UpsTokenManager`**: Client-credentials flow; acquires token, caches it, and considers it expired a configurable buffer (e.g. 60s) before actual expiry. `getValidToken()` returns a valid token and refreshes when needed.
- **Transparent to callers**: The HTTP client used for the Rating API gets the token via an interceptor; rate calls don't handle auth explicitly.
- **Injectible HTTP**: Both OAuth and Rating API use an `HttpClient` interface so tests can stub the entire HTTP layer.

### Error Handling

- **`CarrierError`**: Structured errors with `code`, `message`, optional `carrier`, `statusCode`, `details`, `cause`. Codes: `VALIDATION_ERROR`, `AUTH_FAILURE`, `RATE_LIMITED`, `CARRIER_ERROR`, `NETWORK_ERROR`, `TIMEOUT`, `MALFORMED_RESPONSE`, `UNKNOWN`.
- **No swallowed exceptions**: Failures are turned into `CarrierError` (or rethrown). Express route and service layer map these to HTTP status and JSON body.

### Configuration

- All secrets and env-specific values come from **environment variables**. A single `getConfig()` (Zod-validated) exposes typed config. No hardcoded credentials.
- `.env.example` lists required/optional variables (e.g. `UPS_CLIENT_ID`, `UPS_CLIENT_SECRET`, timeouts, token buffer).

## How to Run

### Prerequisites

- Node.js 18+
- npm (or yarn)

### Install and build

```bash
npm install
npm run build
```

### Environment

Copy `.env.example` to `.env` and set at least:

- `UPS_CLIENT_ID` – UPS API client ID (from [UPS Developer Portal](https://developer.ups.com))
- `UPS_CLIENT_SECRET` – UPS API client secret

You don't need real credentials to run tests; the integration tests stub HTTP.

### Start the server

```bash
npm start
# or for development with reload:
npm run dev
```

Server listens on `PORT` (default 3000).

### API

- **POST /rates** – Rate shop  
  - Body: `RateRequest` (origin/destination addresses, packages, optional `serviceLevel`).  
  - Query: `?carrier=UPS` to limit to one carrier.  
  - Response: `{ quotes: RateQuote[] }`.

- **GET /health** – Readiness.

Example request:

```bash
curl -X POST http://localhost:3000/rates \
  -H "Content-Type: application/json" \
  -d '{
    "origin": { "address": { "line1": "123 Main St", "city": "Atlanta", "postalCode": "30301", "countryCode": "US" } },
    "destination": { "address": { "line1": "456 Oak Ave", "city": "New York", "postalCode": "10001", "countryCode": "US" } },
    "packages": [{ "weight": 2.5, "weightUnit": "kg" }]
  }'
```

Example response:

```json
{
  "quotes": [
    {
      "carrier": "UPS",
      "serviceCode": "03",
      "serviceName": "UPS Ground",
      "amount": 12.45,
      "currency": "USD",
      "estimatedDays": 5
    },
    {
      "carrier": "UPS",
      "serviceCode": "02",
      "serviceName": "UPS 2nd Day Air",
      "amount": 24.90,
      "currency": "USD",
      "estimatedDays": 2
    }
  ]
}
```

### Tests

```bash
npm test
```

Integration tests (in `tests/integration/`) use stubbed OAuth and Rating HTTP and verify:

- Request payloads are built correctly from domain models.
- Successful UPS responses are parsed into normalized `RateQuote[]`.
- Auth token lifecycle (acquisition; reuse is implied by single OAuth stub for multiple rate calls when using the real token manager).
- Error paths: 4xx/5xx, malformed JSON, timeouts, and validation produce the expected structured `CarrierError`.

## Project Structure

```
src/
  config/           # Env-based config (Zod)
  domain/           # Address, Package, RateRequest, RateQuote, validation
  errors/            # CarrierError and codes
  carriers/
    base/           # RateProvider interface
    ups/             # Auth, HTTP client, rating mapper, provider
  services/          # getRates (multi-carrier or single)
  routes/            # Express POST /rates, GET /health
  index.ts           # Express app entry
tests/
  fixtures/          # Sample UPS API responses (ups-responses.ts)
  stubs/             # HTTP stubs for OAuth + Rating API (http-stub.ts)
  integration/       # UPS rating integration tests (ups-rating.integration.test.ts)
.env.example
```

## UPS API verification (developer.ups.com/tag/Rating)

Checked against [UPS Rating API reference](https://developer.ups.com/tag/Rating?loc=en_US):

| Doc item | Our implementation |
|----------|--------------------|
| **Path** | `POST /rating/{version}/{requestoption}` ✓ We use `/rating/v2409/Shop`. |
| **version** | Required, default `v2409`, valid: v2409 ✓ Configurable via `UPS_RATING_VERSION`. |
| **requestoption** | Required; valid: Rate, Shop, Ratetimeintransit, Shoptimeintransit ✓ We use `Shop` for rate shopping. |
| **Request body** | `RateRequest` with `Request` and `Shipment` ✓ We send `{ RateRequest: { Request: {}, Shipment: {...} } }`. |
| **Response** | `RateResponse` with `Response` and `RatedShipment[]` ✓ We parse and normalize to `RateQuote[]`. |
| **Responses** | 200, 400, 401, 403, 429 ✓ All mapped to HTTP status and structured `CarrierError`. |
| **Header transactionSrc** | Optional, default "testing", max 512 chars ✓ Sent on every Rating request (default `testing`, override via `UPS_TRANSACTION_SRC`). |
| **Header transId** | Optional, unique request id, max 32 chars | Not sent; can be added later for tracing. |

- **Security**: OAuth2 client_credentials; Token URL from `UPS_OAUTH_URL` or `{UPS_BASE_URL}/security/v1/oauth/token` (sandbox: wwwcie.ups.com, production: onlinetools.ups.com).

## What I'd Improve With More Time

1. **Token refresh on 401**: Have the Rating API client detect 401, clear token cache, refresh once, and retry the rate request before failing.
2. **Multi-carrier aggregation**: When calling multiple carriers in `getRates()`, return partial results plus per-carrier errors instead of only merging successful quotes.
3. **Request ID / correlation**: Add optional headers `transId` and `transactionSrc` (per UPS docs) and a request ID in error details for tracing.
4. **FedEx/USPS skeletons**: Add a `carriers/fedex` (and optionally USPS) module with the same `RateProvider` interface and placeholder implementations so the "add a carrier without touching others" pattern is obvious.

## License

Internal assessment; no license specified.
