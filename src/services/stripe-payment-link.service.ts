import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { StripeDefaultsService } from '../utils/stripe-defaults';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

export interface CreatePaymentLinkForPriceInput {
  priceId: string;
  quantity?: number;
  allowPromotionCodes?: boolean;
  afterCompletionUrl?: string;
  metadata?: Stripe.MetadataParam;
}

export interface CreateOneTimePaymentLinkInput {
  amount: number;
  currency?: string;
  productName: string;
  quantity?: number;
  allowPromotionCodes?: boolean;
  afterCompletionUrl?: string;
  metadata?: Stripe.MetadataParam;
}

@Injectable()
export class StripePaymentLinkService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    private readonly defaults: StripeDefaultsService,
  ) {}

  create(params: Stripe.PaymentLinkCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.paymentLinks.create(params, this.withIdempotency(options));
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.paymentLinks.retrieve(id, {}, options);
  }

  update(
    id: string,
    params: Stripe.PaymentLinkUpdateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.paymentLinks.update(id, params, this.withIdempotency(options));
  }

  list(params: Stripe.PaymentLinkListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.paymentLinks.list(params, options);
  }

  createForPrice(input: CreatePaymentLinkForPriceInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        line_items: [{ price: input.priceId, quantity: input.quantity ?? 1 }],
        allow_promotion_codes: input.allowPromotionCodes,
        metadata: input.metadata,
        ...(input.afterCompletionUrl
          ? {
              after_completion: {
                type: 'redirect' as const,
                redirect: { url: input.afterCompletionUrl },
              },
            }
          : {}),
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `plink-price-${input.priceId}`,
      },
    );
  }

  createOneTime(input: CreateOneTimePaymentLinkInput, options?: Stripe.RequestOptions) {
    return this.create(
      {
        line_items: [
          {
            quantity: input.quantity ?? 1,
            price_data: {
              currency: this.defaults.currency(input.currency),
              unit_amount: input.amount,
              product_data: { name: input.productName },
            },
          },
        ],
        allow_promotion_codes: input.allowPromotionCodes,
        metadata: input.metadata,
        ...(input.afterCompletionUrl
          ? {
              after_completion: {
                type: 'redirect' as const,
                redirect: { url: input.afterCompletionUrl },
              },
            }
          : {}),
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `plink-once-${input.productName}-${input.amount}`,
      },
    );
  }

  deactivate(id: string, options?: Stripe.RequestOptions) {
    return this.update(id, { active: false }, options);
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const key = options?.idempotencyKey ?? getStripeIdempotencyKeyFromContext();
    if (!key) return options;
    return { ...options, idempotencyKey: key };
  }
}
