import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { StripeDefaultsService } from '../utils/stripe-defaults';

export interface CreateOneTimePaymentInput {
  orderId: string;
  amount: number;
  currency?: string;
  successUrl: string;
  cancelUrl: string;
  customerId?: string;
  productName?: string;
  metadata?: Stripe.MetadataParam;
}

@Injectable()
export class StripeCheckoutService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    private readonly defaults: StripeDefaultsService,
  ) {}

  create(params: Stripe.Checkout.SessionCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.checkout.sessions.create(
      this.defaults.applyCheckoutDefaults(params),
      options,
    );
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.checkout.sessions.retrieve(id, {}, options);
  }

  expire(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.checkout.sessions.expire(id, {}, options);
  }

  createOneTimePayment(input: CreateOneTimePaymentInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        mode: 'payment',
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        customer: input.customerId,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: this.defaults.currency(input.currency),
              unit_amount: input.amount,
              product_data: {
                name: input.productName ?? `Order ${input.orderId}`,
              },
            },
          },
        ],
        metadata: { orderId: input.orderId, ...input.metadata },
      },
      {
        idempotencyKey: `checkout-order-${input.orderId}`,
        ...options,
      },
    );
  }
}
