/**
 * Realistic UPS Rating API responses based on UPS documentation (for stubbed integration tests).
 */

export const upsRateSuccess = {
  RateResponse: {
    Response: {
      ResponseStatus: { Code: '1', Description: 'Success' },
    },
    RatedShipment: [
      {
        Service: { Code: '03', Name: 'Ground' },
        BillingWeight: { Weight: '5.0', Unit: { Code: 'LBS' } },
        TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '12.45' },
        TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '12.45' },
        GuaranteedDelivery: { BusinessDaysInTransit: '3' },
      },
      {
        Service: { Code: '07', Name: 'Express' },
        BillingWeight: { Weight: '5.0', Unit: { Code: 'LBS' } },
        TransportationCharges: { CurrencyCode: 'USD', MonetaryValue: '28.90' },
        TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '28.90' },
        GuaranteedDelivery: { BusinessDaysInTransit: '1' },
      },
    ],
  },
};

export const upsRateSingleService = {
  RateResponse: {
    Response: { ResponseStatus: { Code: '1' } },
    RatedShipment: {
      Service: { Code: '03', Name: 'Ground' },
      TotalCharges: { CurrencyCode: 'USD', MonetaryValue: '9.99' },
    },
  },
};

export const upsFaultResponse = {
  Fault: {
    detail: {
      Errors: {
        ErrorDetail: [
          {
            PrimaryErrorCode: {
              Code: '120105',
              Description: 'Invalid or missing postal code',
            },
          },
        ],
      },
    },
  },
};

export const upsRateEmpty = {
  RateResponse: {
    Response: { ResponseStatus: { Code: '1' } },
  },
};
