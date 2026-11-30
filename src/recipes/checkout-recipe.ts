import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { OnStripeEvent } from '../decorators/on-stripe-event.decorator';
import { getEventObject, type TypedStripeEvent } from '../events/stripe-event-types';
import { StripeCheckoutService } from '../services/stripe-checkout.service';
import { StripeCustomerService } from '../services/stripe-customer.service';

export interface StartCheckoutRecipeInput {
  orderId: string;
  amount: number;
  email: string;
  userId: string;
  successUrl: string;
  cancelUrl: string;
  currency?: string;
  productName?: string;
  metadata?: Stripe.MetadataParam;
}

export interface StartCheckoutRecipeResult {
  customer: Stripe.Customer;
  customerCreated: boolean;
  session: Stripe.Checkout.Session;
}

@Injectable()
export class StripeCheckoutRecipeService {
  constructor(
    private readonly customers: StripeCustomerService,
    private readonly checkout: StripeCheckoutService,
  ) {}

  async startCheckout(
    input: StartCheckoutRecipeInput,
    options?: Stripe.RequestOptions,
  ): Promise<StartCheckoutRecipeResult> {
    const { customer, created } = await this.customers.findOrCreate(
      {
        email: input.email,
        userId: input.userId,
      },
      options,
    );

    const session = await this.checkout.createOneTimePayment(
      {
        orderId: input.orderId,
        amount: input.amount,
        currency: input.currency,
        customerId: customer.id,
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
        productName: input.productName,
        metadata: input.metadata,
      },
      options,
    );

    return {
      customer,
      customerCreated: created,
      session,
    };
  }
}

export type CheckoutCompletedCallback = (
  session: Stripe.Checkout.Session,
  event: TypedStripeEvent<'checkout.session.completed'>,
) => unknown | Promise<unknown>;

export function createCheckoutCompletedHandler(onSuccess: CheckoutCompletedCallback) {
  @Injectable()
  class CheckoutCompletedHandlerTemplate {
    @OnStripeEvent('checkout.session.completed')
    handle(event: TypedStripeEvent<'checkout.session.completed'>) {
      return onSuccess(getEventObject(event), event);
    }
  }

  return CheckoutCompletedHandlerTemplate;
}
