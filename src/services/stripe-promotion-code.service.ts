import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

export interface CreatePromotionCodeInput {
  couponId: string;
  code?: string;
  active?: boolean;
  maxRedemptions?: number;
  expiresAt?: number;
  customerId?: string;
  metadata?: Stripe.MetadataParam;
}

@Injectable()
export class StripePromotionCodeService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  create(params: Stripe.PromotionCodeCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.promotionCodes.create(params, this.withIdempotency(options));
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.promotionCodes.retrieve(id, {}, options);
  }

  update(
    id: string,
    params: Stripe.PromotionCodeUpdateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.promotionCodes.update(id, params, this.withIdempotency(options));
  }

  list(params: Stripe.PromotionCodeListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.promotionCodes.list(params, options);
  }

  createForCoupon(input: CreatePromotionCodeInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        coupon: input.couponId,
        code: input.code,
        active: input.active,
        max_redemptions: input.maxRedemptions,
        expires_at: input.expiresAt,
        customer: input.customerId,
        metadata: input.metadata,
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          (input.code ? `promo-${input.code}` : undefined),
      },
    );
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const key = options?.idempotencyKey ?? getStripeIdempotencyKeyFromContext();
    if (!key) return options;
    return { ...options, idempotencyKey: key };
  }
}
