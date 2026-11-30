import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { StripeDefaultsService } from '../utils/stripe-defaults';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

export interface CreateOneTimePriceInput {
  productId: string;
  amount: number;
  currency?: string;
  nickname?: string;
  metadata?: Stripe.MetadataParam;
  lookupKey?: string;
}

export interface CreateRecurringPriceInput extends CreateOneTimePriceInput {
  interval: Stripe.PriceCreateParams.Recurring.Interval;
  intervalCount?: number;
  usageType?: Stripe.PriceCreateParams.Recurring.UsageType;
  meter?: string;
}

@Injectable()
export class StripePriceService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    private readonly defaults: StripeDefaultsService,
  ) {}

  create(params: Stripe.PriceCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.prices.create(
      {
        ...params,
        currency: this.defaults.currency(params.currency),
      },
      this.withIdempotency(options),
    );
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.prices.retrieve(id, {}, options);
  }

  update(id: string, params: Stripe.PriceUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.prices.update(id, params, this.withIdempotency(options));
  }

  list(params: Stripe.PriceListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.prices.list(params, options);
  }

  search(params: Stripe.PriceSearchParams, options?: Stripe.RequestOptions) {
    return this.stripe.prices.search(params, options);
  }

  createOneTime(input: CreateOneTimePriceInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        product: input.productId,
        unit_amount: input.amount,
        currency: this.defaults.currency(input.currency),
        nickname: input.nickname,
        metadata: input.metadata,
        lookup_key: input.lookupKey,
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `price-once-${input.productId}-${input.amount}`,
      },
    );
  }

  createRecurring(input: CreateRecurringPriceInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        product: input.productId,
        unit_amount: input.amount,
        currency: this.defaults.currency(input.currency),
        nickname: input.nickname,
        metadata: input.metadata,
        lookup_key: input.lookupKey,
        recurring: {
          interval: input.interval,
          interval_count: input.intervalCount,
          usage_type: input.usageType,
          meter: input.meter,
        },
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `price-recurring-${input.productId}-${input.interval}-${input.amount}`,
      },
    );
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const key = options?.idempotencyKey ?? getStripeIdempotencyKeyFromContext();
    if (!key) return options;
    return { ...options, idempotencyKey: key };
  }
}
