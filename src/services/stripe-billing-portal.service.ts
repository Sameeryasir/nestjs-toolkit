import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';

@Injectable()
export class StripeBillingPortalService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  createSession(
    params: Stripe.BillingPortal.SessionCreateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.billingPortal.sessions.create(params, options);
  }

  openCustomerPortal(
    input: { customerId: string; returnUrl: string },
    options?: Stripe.RequestOptions,
  ) {
    return this.createSession(
      {
        customer: input.customerId,
        return_url: input.returnUrl,
      },
      options,
    );
  }
}
