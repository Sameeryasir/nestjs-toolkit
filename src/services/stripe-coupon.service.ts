import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { StripeDefaultsService } from '../utils/stripe-defaults';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

export interface CreatePercentOffCouponInput {
  percentOff: number;
  duration?: Stripe.CouponCreateParams.Duration;
  durationInMonths?: number;
  name?: string;
  metadata?: Stripe.MetadataParam;
  id?: string;
}

export interface CreateAmountOffCouponInput {
  amountOff: number;
  currency?: string;
  duration?: Stripe.CouponCreateParams.Duration;
  durationInMonths?: number;
  name?: string;
  metadata?: Stripe.MetadataParam;
  id?: string;
}

@Injectable()
export class StripeCouponService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    private readonly defaults: StripeDefaultsService,
  ) {}

  create(params: Stripe.CouponCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.coupons.create(params, this.withIdempotency(options));
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.coupons.retrieve(id, {}, options);
  }

  update(id: string, params: Stripe.CouponUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.coupons.update(id, params, this.withIdempotency(options));
  }

  list(params: Stripe.CouponListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.coupons.list(params, options);
  }

  del(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.coupons.del(id, {}, options);
  }

  createPercentOff(input: CreatePercentOffCouponInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        percent_off: input.percentOff,
        duration: input.duration ?? 'once',
        duration_in_months: input.durationInMonths,
        name: input.name,
        metadata: input.metadata,
        id: input.id,
      },
      options,
    );
  }

  createAmountOff(input: CreateAmountOffCouponInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        amount_off: input.amountOff,
        currency: this.defaults.currency(input.currency),
        duration: input.duration ?? 'once',
        duration_in_months: input.durationInMonths,
        name: input.name,
        metadata: input.metadata,
        id: input.id,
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
