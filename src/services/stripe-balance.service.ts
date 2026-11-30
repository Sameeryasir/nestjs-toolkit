import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { StripeDefaultsService } from '../utils/stripe-defaults';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

export interface CreateTransferInput {
  amount: number;
  destination: string;
  currency?: string;
  transferGroup?: string;
  sourceTransaction?: string;
  description?: string;
  metadata?: Stripe.MetadataParam;
}

export interface CreatePayoutInput {
  amount: number;
  currency?: string;
  description?: string;
  destination?: string;
  method?: Stripe.PayoutCreateParams.Method;
  metadata?: Stripe.MetadataParam;
  statementDescriptor?: string;
}

@Injectable()
export class StripeBalanceService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    private readonly defaults: StripeDefaultsService,
  ) {}

  retrieve(options?: Stripe.RequestOptions) {
    return this.stripe.balance.retrieve(options);
  }

  listBalanceTransactions(
    params: Stripe.BalanceTransactionListParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.balanceTransactions.list(params, options);
  }

  retrieveBalanceTransaction(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.balanceTransactions.retrieve(id, {}, options);
  }

  createTransfer(params: Stripe.TransferCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.transfers.create(
      {
        ...params,
        currency: this.defaults.currency(params.currency),
      },
      this.withIdempotency(options),
    );
  }

  transferToConnectedAccount(input: CreateTransferInput, options?: Stripe.RequestOptions) {
    return this.createTransfer(
      {
        amount: input.amount,
        currency: this.defaults.currency(input.currency),
        destination: input.destination,
        transfer_group: input.transferGroup,
        source_transaction: input.sourceTransaction,
        description: input.description,
        metadata: input.metadata,
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          (input.transferGroup
            ? `transfer-${input.transferGroup}-${input.destination}`
            : undefined),
      },
    );
  }

  retrieveTransfer(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.transfers.retrieve(id, {}, options);
  }

  updateTransfer(
    id: string,
    params: Stripe.TransferUpdateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.transfers.update(id, params, this.withIdempotency(options));
  }

  listTransfers(params: Stripe.TransferListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.transfers.list(params, options);
  }

  reverseTransfer(
    id: string,
    params: Stripe.TransferCreateReversalParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.transfers.createReversal(id, params, this.withIdempotency(options));
  }

  createPayout(params: Stripe.PayoutCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.payouts.create(
      {
        ...params,
        currency: this.defaults.currency(params.currency),
      },
      this.withIdempotency(options),
    );
  }

  payout(input: CreatePayoutInput, options?: Stripe.RequestOptions) {
    return this.createPayout(
      {
        amount: input.amount,
        currency: this.defaults.currency(input.currency),
        description: input.description,
        destination: input.destination,
        method: input.method,
        metadata: input.metadata,
        statement_descriptor: input.statementDescriptor,
      },
      options,
    );
  }

  retrievePayout(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.payouts.retrieve(id, {}, options);
  }

  updatePayout(id: string, params: Stripe.PayoutUpdateParams, options?: Stripe.RequestOptions) {
    return this.stripe.payouts.update(id, params, this.withIdempotency(options));
  }

  listPayouts(params: Stripe.PayoutListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.payouts.list(params, options);
  }

  cancelPayout(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.payouts.cancel(id, {}, options);
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const key = options?.idempotencyKey ?? getStripeIdempotencyKeyFromContext();
    if (!key) return options;
    return { ...options, idempotencyKey: key };
  }
}
