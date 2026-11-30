import { Injectable, Logger } from '@nestjs/common';
import {
  OnStripeEvent,
  getEventObject,
  type TypedStripeEvent,
} from '@neststripe/kit';

@Injectable()
export class SubscriptionHandlers {
  private readonly logger = new Logger(SubscriptionHandlers.name);

  @OnStripeEvent('customer.subscription.created')
  onCreated(event: TypedStripeEvent<'customer.subscription.created'>) {
    const subscription = getEventObject(event);
    this.logger.log(`Subscription created: ${subscription.id}`);
  }

  @OnStripeEvent('customer.subscription.deleted')
  onDeleted(event: TypedStripeEvent<'customer.subscription.deleted'>) {
    const subscription = getEventObject(event);
    this.logger.log(`Subscription ended: ${subscription.id}`);
  }

  @OnStripeEvent('invoice.paid')
  onInvoicePaid(event: TypedStripeEvent<'invoice.paid'>) {
    const invoice = getEventObject(event);
    this.logger.log(`Invoice paid: ${invoice.id}`);
  }
}
