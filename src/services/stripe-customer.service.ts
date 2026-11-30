import { BadRequestException, Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { STRIPE_KIT_USER_ID_METADATA_KEY } from '../stripe.constants';

export interface SyncCustomerInput {
  email?: string;
  userId?: string;
  name?: string;
  phone?: string;
  metadata?: Stripe.MetadataParam;
}

export interface SyncCustomerResult {
  customer: Stripe.Customer;
  created: boolean;
}

@Injectable()
export class StripeCustomerService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  create(params: Stripe.CustomerCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.customers.create(params, options);
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.customers.retrieve(id, {}, options);
  }

  update(id: string, params: Stripe.CustomerUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.customers.update(id, params, options);
  }

  delete(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.customers.del(id, {}, options);
  }

  list(params: Stripe.CustomerListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.customers.list(params, options);
  }

  search(params: Stripe.CustomerSearchParams, options?: Stripe.RequestOptions) {
    return this.stripe.customers.search(params, options);
  }

  async findOrCreate(
    input: SyncCustomerInput,
    options?: Stripe.RequestOptions,
  ): Promise<SyncCustomerResult> {
    const email = input.email?.trim();
    const userId = input.userId?.trim();

    if (!email && !userId) {
      throw new BadRequestException(
        'findOrCreate requires at least email or userId to sync a Stripe customer',
      );
    }

    const existing = await this.findExisting(email, userId, options);
    if (existing) {
      const customer = await this.alignExisting(existing, input, options);
      return { customer, created: false };
    }

    const metadata: Stripe.MetadataParam = {
      ...input.metadata,
      ...(userId ? { [STRIPE_KIT_USER_ID_METADATA_KEY]: userId } : {}),
    };

    const customer = await this.create(
      {
        email,
        name: input.name,
        phone: input.phone,
        metadata,
      },
      {
        idempotencyKey:
          options?.idempotencyKey ??
          (userId
            ? `nestjs-stripe-customer-user-${userId}`
            : `nestjs-stripe-customer-email-${email}`),
        ...options,
      },
    );

    return { customer, created: true };
  }

  sync(input: SyncCustomerInput, options?: Stripe.RequestOptions) {
    return this.findOrCreate(input, options);
  }

  private async findExisting(
    email: string | undefined,
    userId: string | undefined,
    options?: Stripe.RequestOptions,
  ): Promise<Stripe.Customer | null> {
    if (userId) {
      const byUser = await this.searchFirst(
        `metadata['${STRIPE_KIT_USER_ID_METADATA_KEY}']:'${escapeSearchValue(userId)}'`,
        options,
      );
      if (byUser) return byUser;
    }

    if (email) {
      return this.searchFirst(`email:'${escapeSearchValue(email)}'`, options);
    }

    return null;
  }

  private async searchFirst(
    query: string,
    options?: Stripe.RequestOptions,
  ): Promise<Stripe.Customer | null> {
    const result = await this.search({ query, limit: 1 }, options);
    const customer = result.data[0] as (Stripe.Customer & { deleted?: boolean }) | undefined;
    if (!customer || customer.deleted === true) return null;
    return customer;
  }

  private async alignExisting(
    existing: Stripe.Customer,
    input: SyncCustomerInput,
    options?: Stripe.RequestOptions,
  ): Promise<Stripe.Customer> {
    const email = input.email?.trim();
    const userId = input.userId?.trim();
    const updates: Stripe.CustomerUpdateParams = {};

    if (email && existing.email !== email) {
      updates.email = email;
    }
    if (input.name && existing.name !== input.name) {
      updates.name = input.name;
    }
    if (input.phone && existing.phone !== input.phone) {
      updates.phone = input.phone;
    }

    const nextMetadata: Stripe.MetadataParam = {
      ...(existing.metadata ?? {}),
      ...input.metadata,
    };
    if (
      userId &&
      existing.metadata?.[STRIPE_KIT_USER_ID_METADATA_KEY] !== userId
    ) {
      nextMetadata[STRIPE_KIT_USER_ID_METADATA_KEY] = userId;
    }

    const metadataChanged = Object.keys(nextMetadata).some(
      (key) => String(existing.metadata?.[key] ?? '') !== String(nextMetadata[key] ?? ''),
    );
    if (metadataChanged) {
      updates.metadata = nextMetadata;
    }

    if (Object.keys(updates).length === 0) {
      return existing;
    }

    return this.update(existing.id, updates, options);
  }
}

function escapeSearchValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}
