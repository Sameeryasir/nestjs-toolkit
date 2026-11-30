import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';

@Injectable()
export class StripePaymentMethodService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  attach(id: string, params: Stripe.PaymentMethodAttachParams, options?: Stripe.RequestOptions) {
    return this.stripe.paymentMethods.attach(id, params, options);
  }

  detach(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.paymentMethods.detach(id, {}, options);
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.paymentMethods.retrieve(id, {}, options);
  }

  list(params: Stripe.PaymentMethodListParams, options?: Stripe.RequestOptions) {
    return this.stripe.paymentMethods.list(params, options);
  }
}
