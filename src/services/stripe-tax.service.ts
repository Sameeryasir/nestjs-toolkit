import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { StripeDefaultsService } from '../utils/stripe-defaults';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

export interface CalculateTaxInput {
  currency?: string;
  lineItems: Stripe.Tax.CalculationCreateParams.LineItem[];
  customerId?: string;
  customerDetails?: Stripe.Tax.CalculationCreateParams.CustomerDetails;
  shippingCost?: Stripe.Tax.CalculationCreateParams.ShippingCost;
  shipFromDetails?: Stripe.Tax.CalculationCreateParams.ShipFromDetails;
}

@Injectable()
export class StripeTaxService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    private readonly defaults: StripeDefaultsService,
  ) {}

  createCalculation(
    params: Stripe.Tax.CalculationCreateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.tax.calculations.create(
      {
        ...params,
        currency: this.defaults.currency(params.currency),
      },
      this.withIdempotency(options),
    );
  }

  calculate(input: CalculateTaxInput, options?: Stripe.RequestOptions) {
    return this.createCalculation(
      {
        currency: this.defaults.currency(input.currency),
        line_items: input.lineItems,
        customer: input.customerId,
        customer_details: input.customerDetails,
        shipping_cost: input.shippingCost,
        ship_from_details: input.shipFromDetails,
      },
      options,
    );
  }

  listCalculationLineItems(
    calculationId: string,
    params: Stripe.Tax.CalculationListLineItemsParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.tax.calculations.listLineItems(calculationId, params, options);
  }

  createTransactionFromCalculation(
    params: Stripe.Tax.TransactionCreateFromCalculationParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.tax.transactions.createFromCalculation(
      params,
      this.withIdempotency(options),
    );
  }

  retrieveTransaction(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.tax.transactions.retrieve(id, {}, options);
  }

  retrieveSettings(options?: Stripe.RequestOptions) {
    return this.stripe.tax.settings.retrieve(options);
  }

  updateSettings(params: Stripe.Tax.SettingsUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.tax.settings.update(params, this.withIdempotency(options));
  }

  createTaxRate(params: Stripe.TaxRateCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.taxRates.create(params, this.withIdempotency(options));
  }

  retrieveTaxRate(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.taxRates.retrieve(id, {}, options);
  }

  updateTaxRate(id: string, params: Stripe.TaxRateUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.taxRates.update(id, params, this.withIdempotency(options));
  }

  listTaxRates(params: Stripe.TaxRateListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.taxRates.list(params, options);
  }

  listTaxCodes(params: Stripe.TaxCodeListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.taxCodes.list(params, options);
  }

  retrieveTaxCode(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.taxCodes.retrieve(id, {}, options);
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const key = options?.idempotencyKey ?? getStripeIdempotencyKeyFromContext();
    if (!key) return options;
    return { ...options, idempotencyKey: key };
  }
}
