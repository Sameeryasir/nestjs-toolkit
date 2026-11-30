import { Inject, Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { STRIPE_OPTIONS } from '../stripe.constants';
import type { StripeModuleOptions } from '../interfaces/stripe-options.interface';

@Injectable()
export class StripeDefaultsService {
  constructor(@Inject(STRIPE_OPTIONS) private readonly options: StripeModuleOptions) {}

  currency(explicit?: string): string {
    return explicit ?? this.options.defaults?.currency ?? 'usd';
  }

  applyPaymentIntentDefaults(
    params: Stripe.PaymentIntentCreateParams,
  ): Stripe.PaymentIntentCreateParams {
    const next: Stripe.PaymentIntentCreateParams = {
      ...params,
      currency: this.currency(params.currency),
    };

    if (!next.statement_descriptor && this.options.defaults?.statementDescriptor) {
      next.statement_descriptor = this.options.defaults.statementDescriptor;
    }
    if (
      !next.statement_descriptor_suffix &&
      this.options.defaults?.statementDescriptorSuffix
    ) {
      next.statement_descriptor_suffix = this.options.defaults.statementDescriptorSuffix;
    }

    return next;
  }

  applyCheckoutDefaults(
    params: Stripe.Checkout.SessionCreateParams,
  ): Stripe.Checkout.SessionCreateParams {
    if (!params.line_items?.length) return params;

    const lineItems = params.line_items.map((item) => {
      if (!item.price_data) return item;
      return {
        ...item,
        price_data: {
          ...item.price_data,
          currency: item.price_data.currency ?? this.currency(),
        },
      };
    });

    return { ...params, line_items: lineItems };
  }
}
