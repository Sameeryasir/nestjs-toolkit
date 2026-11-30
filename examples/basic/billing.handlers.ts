import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { OnStripeEvent } from '@neststripe/kit';

@Injectable()
export class BillingHandlers {
  private readonly logger = new Logger(BillingHandlers.name);

  @OnStripeEvent('payment_intent.succeeded')
  onPaid(event: Stripe.Event) {
    this.logger.log(`Payment succeeded: ${event.id}`);
  }

  @OnStripeEvent('customer.subscription.deleted')
  onSubscriptionEnded(event: Stripe.Event) {
    this.logger.log(`Subscription ended: ${event.id}`);
  }
}
