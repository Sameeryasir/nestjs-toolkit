import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';

export interface SaveCardForLaterInput {
  customerId: string;
  usage?: Stripe.SetupIntentCreateParams.Usage;
  paymentMethodTypes?: string[];
  metadata?: Stripe.MetadataParam;
  paymentMethodId?: string;
}

@Injectable()
export class StripeSetupIntentService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  create(params: Stripe.SetupIntentCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.setupIntents.create(params, options);
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.setupIntents.retrieve(id, {}, options);
  }

  confirm(
    id: string,
    params: Stripe.SetupIntentConfirmParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.setupIntents.confirm(id, params, options);
  }

  cancel(
    id: string,
    params: Stripe.SetupIntentCancelParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.setupIntents.cancel(id, params, options);
  }

  list(params: Stripe.SetupIntentListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.setupIntents.list(params, options);
  }

  saveCardForLater(input: SaveCardForLaterInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        customer: input.customerId,
        usage: input.usage ?? 'off_session',
        payment_method_types: input.paymentMethodTypes ?? ['card'],
        payment_method: input.paymentMethodId,
        metadata: input.metadata,
      },
      {
        idempotencyKey:
          options?.idempotencyKey ??
          `setup-card-${input.customerId}${input.paymentMethodId ? `-${input.paymentMethodId}` : ''}`,
        ...options,
      },
    );
  }
}
