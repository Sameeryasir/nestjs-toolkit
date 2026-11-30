import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';

export interface StartPlanInput {
  customerId: string;
  priceId: string;
  trialDays?: number;
  metadata?: Stripe.MetadataParam;
}

@Injectable()
export class StripeSubscriptionService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  create(params: Stripe.SubscriptionCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.subscriptions.create(params, options);
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.subscriptions.retrieve(id, {}, options);
  }

  update(id: string, params: Stripe.SubscriptionUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.subscriptions.update(id, params, options);
  }

  cancel(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.subscriptions.cancel(id, {}, options);
  }

  list(params: Stripe.SubscriptionListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.subscriptions.list(params, options);
  }

  startPlan(input: StartPlanInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        customer: input.customerId,
        items: [{ price: input.priceId }],
        trial_period_days: input.trialDays,
        metadata: input.metadata,
      },
      {
        idempotencyKey: `start-plan-${input.customerId}-${input.priceId}`,
        ...options,
      },
    );
  }

  cancelAtPeriodEnd(subscriptionId: string, options?: Stripe.RequestOptions) {
    return this.update(subscriptionId, { cancel_at_period_end: true }, options);
  }
}
