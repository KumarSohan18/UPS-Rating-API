/**
 * UPS Rating API request/response shapes (based on UPS API documentation).
 * These are internal to the UPS adapter; callers never see them.
 */

export interface UpsAddress {
  AddressLine?: string[];
  City: string;
  StateProvinceCode?: string;
  PostalCode: string;
  CountryCode: string;
}

export interface UpsShipTo {
  Name?: string;
  Address: UpsAddress;
}

export interface UpsPackage {
  Packaging?: { Code: string };
  Dimensions?: { Length: string; Width: string; Height: string; Unit: { Code: string } };
  PackageWeight: { Weight: string; Unit: { Code: string } };
}

export interface UpsShipment {
  Shipper: { Address: UpsAddress };
  ShipTo: UpsShipTo;
  ShipFrom?: { Address: UpsAddress };
  Package: UpsPackage | UpsPackage[];
  Service?: { Code: string };
}

export interface UpsRateRequest {
  RateRequest?: {
    Request?: { RequestOption?: string[] };
    Shipment: UpsShipment;
  };
  /** Some UPS APIs wrap in ShipmentRequest */
  Shipment?: UpsShipment;
}

export interface UpsTransportationCharges {
  CurrencyCode: string;
  MonetaryValue: string;
}

export interface UpsRatedShipment {
  Service?: { Code: string; Name?: string };
  BillingWeight?: { Weight: string; Unit?: { Code: string } };
  TransportationCharges?: UpsTransportationCharges;
  ServiceOptionsCharges?: UpsTransportationCharges;
  TotalCharges?: UpsTransportationCharges;
  GuaranteedDelivery?: { BusinessDaysInTransit?: string };
  RatedPackage?: Array<{ TransportationCharges?: UpsTransportationCharges }>;
}

export interface UpsRateResponse {
  RateResponse?: {
    Response?: { ResponseStatus?: { Code: string; Description?: string }; Alert?: unknown[] };
    RatedShipment?: UpsRatedShipment | UpsRatedShipment[];
  };
  Fault?: { detail?: { Errors?: { ErrorDetail?: Array<{ PrimaryErrorCode?: { Code: string; Description: string } }> } } };
}
