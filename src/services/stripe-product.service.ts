import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { StripeDefaultsService } from '../utils/stripe-defaults';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

export interface CreateProductWithPriceInput {
  name: string;
  amount: number;
  currency?: string;
  description?: string;
  interval?: Stripe.PriceCreateParams.Recurring.Interval;
  intervalCount?: number;
  metadata?: Stripe.MetadataParam;
  active?: boolean;
}

@Injectable()
export class StripeProductService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    private readonly defaults: StripeDefaultsService,
  ) {}

  create(params: Stripe.ProductCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.products.create(params, this.withIdempotency(options));
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.products.retrieve(id, {}, options);
  }

  update(id: string, params: Stripe.ProductUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.products.update(id, params, this.withIdempotency(options));
  }

  list(params: Stripe.ProductListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.products.list(params, options);
  }

  del(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.products.del(id, {}, options);
  }

  search(params: Stripe.ProductSearchParams, options?: Stripe.RequestOptions) {
    return this.stripe.products.search(params, options);
  }

  async createWithPrice(
    input: CreateProductWithPriceInput,
    options?: Stripe.RequestOptions,
  ): Promise<{ product: Stripe.Product; price: Stripe.Price }> {
    const currency = this.defaults.currency(input.currency);
    const product = await this.create(
      {
        name: input.name,
        description: input.description,
        metadata: input.metadata,
        active: input.active,
      },
      options,
    );

    const price = await this.stripe.prices.create(
      {
        product: product.id,
        unit_amount: input.amount,
        currency,
        active: input.active,
        ...(input.interval
          ? {
              recurring: {
                interval: input.interval,
                interval_count: input.intervalCount,
              },
            }
          : {}),
        metadata: input.metadata,
      },
      this.withIdempotency({
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `price-for-${product.id}`,
      }),
    );

    return { product, price };
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const key = options?.idempotencyKey ?? getStripeIdempotencyKeyFromContext();
    if (!key) return options;
    return { ...options, idempotencyKey: key };
  }
}
