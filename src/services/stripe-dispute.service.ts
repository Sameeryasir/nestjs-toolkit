import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

@Injectable()
export class StripeDisputeService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.disputes.retrieve(id, {}, options);
  }

  update(id: string, params: Stripe.DisputeUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.disputes.update(id, params, this.withIdempotency(options));
  }

  list(params: Stripe.DisputeListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.disputes.list(params, options);
  }

  close(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.disputes.close(id, {}, options);
  }

  submitEvidence(
    id: string,
    evidence: Stripe.DisputeUpdateParams.Evidence,
    options?: Stripe.RequestOptions,
  ) {
    return this.update(
      id,
      {
        evidence,
        submit: true,
      },
      options,
    );
  }

  stageEvidence(
    id: string,
    evidence: Stripe.DisputeUpdateParams.Evidence,
    options?: Stripe.RequestOptions,
  ) {
    return this.update(
      id,
      {
        evidence,
        submit: false,
      },
      options,
    );
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const key = options?.idempotencyKey ?? getStripeIdempotencyKeyFromContext();
    if (!key) return options;
    return { ...options, idempotencyKey: key };
  }
}
