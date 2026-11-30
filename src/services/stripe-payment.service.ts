import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { StripeCustomerService } from './stripe-customer.service';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';
import { StripeDefaultsService } from '../utils/stripe-defaults';

export interface ChargeOrderInput {
  orderId: string;
  amount: number;
  currency?: string;
  customerId?: string;
  metadata?: Stripe.MetadataParam;
}

export interface RefundPaymentInput {
  amount?: number;
  reason?: Stripe.RefundCreateParams.Reason;
  metadata?: Stripe.MetadataParam;
  refundApplicationFee?: boolean;
  reverseTransfer?: boolean;
}

export interface PayForUserInput {
  userId: string;
  email: string;
  amount: number;
  orderId?: string;
  currency?: string;
  name?: string;
  metadata?: Stripe.MetadataParam;
}

export interface PayForUserResult {
  customer: Stripe.Customer;
  customerCreated: boolean;
  paymentIntent: Stripe.PaymentIntent;
}

@Injectable()
export class StripePaymentService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    private readonly customers: StripeCustomerService,
    private readonly defaults: StripeDefaultsService,
  ) {}

  createPaymentIntent(params: Stripe.PaymentIntentCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.paymentIntents.create(
      this.defaults.applyPaymentIntentDefaults(params),
      this.withIdempotency(options),
    );
  }

  getPaymentIntent(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.paymentIntents.retrieve(id, {}, options);
  }

  cancelPaymentIntent(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.paymentIntents.cancel(id, {}, options);
  }

  confirmPaymentIntent(
    id: string,
    params: Stripe.PaymentIntentConfirmParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.paymentIntents.confirm(id, params, this.withIdempotency(options));
  }

  capturePaymentIntent(
    id: string,
    params: Stripe.PaymentIntentCaptureParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.paymentIntents.capture(id, params, this.withIdempotency(options));
  }

  createRefund(params: Stripe.RefundCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.refunds.create(params, this.withIdempotency(options));
  }

  refundPayment(
    paymentIntentId: string,
    input: RefundPaymentInput = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.createRefund(
      {
        payment_intent: paymentIntentId,
        amount: input.amount,
        reason: input.reason,
        metadata: input.metadata,
        refund_application_fee: input.refundApplicationFee,
        reverse_transfer: input.reverseTransfer,
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `refund-${paymentIntentId}${typeof input.amount === 'number' ? `-${input.amount}` : '-full'}`,
      },
    );
  }

  chargeOrder(input: ChargeOrderInput, options?: Stripe.RequestOptions) {
    return this.createPaymentIntent(
      {
        amount: input.amount,
        currency: this.defaults.currency(input.currency),
        customer: input.customerId,
        automatic_payment_methods: { enabled: true },
        metadata: { orderId: input.orderId, ...input.metadata },
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `charge-order-${input.orderId}`,
      },
    );
  }

  async payForUser(
    input: PayForUserInput,
    options?: Stripe.RequestOptions,
  ): Promise<PayForUserResult> {
    const orderId = input.orderId ?? `user-${input.userId}-${input.amount}`;
    const { customer, created } = await this.customers.findOrCreate(
      {
        email: input.email,
        userId: input.userId,
        name: input.name,
      },
      options,
    );

    const paymentIntent = await this.chargeOrder(
      {
        orderId,
        amount: input.amount,
        currency: input.currency,
        customerId: customer.id,
        metadata: input.metadata,
      },
      options,
    );

    return {
      customer,
      customerCreated: created,
      paymentIntent,
    };
  }

  authorizeOrder(input: ChargeOrderInput, options?: Stripe.RequestOptions) {
    return this.createPaymentIntent(
      {
        amount: input.amount,
        currency: this.defaults.currency(input.currency),
        customer: input.customerId,
        capture_method: 'manual',
        automatic_payment_methods: { enabled: true },
        metadata: { orderId: input.orderId, ...input.metadata },
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `authorize-order-${input.orderId}`,
      },
    );
  }

  captureOrder(
    paymentIntentId: string,
    input: { amountToCapture?: number } = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.capturePaymentIntent(
      paymentIntentId,
      typeof input.amountToCapture === 'number'
        ? { amount_to_capture: input.amountToCapture }
        : {},
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `capture-${paymentIntentId}`,
      },
    );
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const fromContext = getStripeIdempotencyKeyFromContext();
    if (!fromContext && !options) return options;
    return {
      ...options,
      idempotencyKey: options?.idempotencyKey ?? fromContext,
    };
  }
}
