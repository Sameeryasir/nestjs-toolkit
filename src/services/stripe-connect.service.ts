import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import {
  destinationChargeParams,
  forConnectedAccount,
  type DestinationChargeParamsInput,
  type StripeRequestOptionsInput,
} from '../utils/stripe-request-options';
import {
  getConnectOnboardingStatus,
  isOnboardingComplete,
  type StripeConnectOnboardingStatus,
} from '../utils/connect-account-status';

@Injectable()
export class StripeConnectService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  accountOptions(
    stripeAccount: string,
    input: Omit<StripeRequestOptionsInput, 'stripeAccount'> = {},
  ): Stripe.RequestOptions {
    return forConnectedAccount(stripeAccount, input);
  }

  createAccount(
    params: Stripe.AccountCreateParams = { type: 'express' },
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.accounts.create(params, options);
  }

  retrieveAccount(accountId: string, options?: Stripe.RequestOptions) {
    return this.stripe.accounts.retrieve(accountId, {}, options);
  }

  updateAccount(
    accountId: string,
    params: Stripe.AccountUpdateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.accounts.update(accountId, params, options);
  }

  createAccountLink(
    params: Stripe.AccountLinkCreateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.accountLinks.create(params, options);
  }

  createOnboardingLink(
    input: {
      accountId: string;
      refreshUrl: string;
      returnUrl: string;
      type?: Stripe.AccountLinkCreateParams['type'];
    },
    options?: Stripe.RequestOptions,
  ) {
    return this.createAccountLink(
      {
        account: input.accountId,
        refresh_url: input.refreshUrl,
        return_url: input.returnUrl,
        type: input.type ?? 'account_onboarding',
      },
      options,
    );
  }

  createLoginLink(
    accountId: string,
    params: Stripe.AccountCreateLoginLinkParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.accounts.createLoginLink(accountId, params, options);
  }

  createTransfer(
    params: Stripe.TransferCreateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.transfers.create(params, options);
  }

  createDestinationPaymentIntent(
    input: DestinationChargeParamsInput & { orderId?: string },
    options?: Stripe.RequestOptions,
  ) {
    const params = destinationChargeParams(input);
    const idempotencyKey =
      options?.idempotencyKey ??
      (input.orderId ? `connect-dest-${input.orderId}` : undefined);

    return this.stripe.paymentIntents.create(params, {
      ...options,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });
  }

  createDirectPaymentIntent(
    stripeAccount: string,
    params: Stripe.PaymentIntentCreateParams,
    input: Omit<StripeRequestOptionsInput, 'stripeAccount'> = {},
  ) {
    return this.stripe.paymentIntents.create(
      {
        automatic_payment_methods: { enabled: true },
        ...params,
      },
      forConnectedAccount(stripeAccount, input),
    );
  }

  getOnboardingStatus(account: Stripe.Account): StripeConnectOnboardingStatus {
    return getConnectOnboardingStatus(account);
  }

  isOnboardingComplete(account: Stripe.Account): boolean {
    return isOnboardingComplete(account);
  }

  async checkOnboardingComplete(
    accountId: string,
    options?: Stripe.RequestOptions,
  ): Promise<StripeConnectOnboardingStatus> {
    const account = await this.retrieveAccount(accountId, options);
    return this.getOnboardingStatus(account as Stripe.Account);
  }
}
