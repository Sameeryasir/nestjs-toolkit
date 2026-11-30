import type Stripe from 'stripe';

export interface StripeRequestOptionsInput {
  idempotencyKey?: string;
  stripeAccount?: string;
  apiVersion?: string;
  maxNetworkRetries?: number;
  timeout?: number;
  idempotency?: string;
}

export function stripeRequestOptions(
  input: StripeRequestOptionsInput = {},
): Stripe.RequestOptions {
  const options: Stripe.RequestOptions = {};
  const idempotencyKey = input.idempotencyKey ?? input.idempotency;

  if (idempotencyKey) options.idempotencyKey = idempotencyKey;
  if (input.stripeAccount) options.stripeAccount = input.stripeAccount;
  if (input.apiVersion) options.apiVersion = input.apiVersion as Stripe.LatestApiVersion;
  if (typeof input.maxNetworkRetries === 'number') {
    options.maxNetworkRetries = input.maxNetworkRetries;
  }
  if (typeof input.timeout === 'number') options.timeout = input.timeout;

  return options;
}

export function forConnectedAccount(
  stripeAccount: string,
  input: Omit<StripeRequestOptionsInput, 'stripeAccount'> = {},
): Stripe.RequestOptions {
  if (typeof stripeAccount !== 'string' || !stripeAccount.trim()) {
    throw new Error('Connected account id (stripeAccount) is required');
  }
  return stripeRequestOptions({ ...input, stripeAccount: stripeAccount.trim() });
}

export interface DestinationChargeParamsInput {
  amount: number;
  connectedAccountId: string;
  currency?: string;
  applicationFeeAmount?: number;
  customerId?: string;
  metadata?: Stripe.MetadataParam;
  automaticPaymentMethods?: boolean;
}

export function destinationChargeParams(
  input: DestinationChargeParamsInput,
): Stripe.PaymentIntentCreateParams {
  if (!input.connectedAccountId?.trim()) {
    throw new Error('connectedAccountId is required for destination charges');
  }

  const params: Stripe.PaymentIntentCreateParams = {
    amount: input.amount,
    currency: input.currency ?? 'usd',
    customer: input.customerId,
    transfer_data: { destination: input.connectedAccountId },
    metadata: input.metadata,
  };

  if (typeof input.applicationFeeAmount === 'number') {
    params.application_fee_amount = input.applicationFeeAmount;
  }

  if (input.automaticPaymentMethods !== false) {
    params.automatic_payment_methods = { enabled: true };
  }

  return params;
}
