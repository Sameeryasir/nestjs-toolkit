import { Injectable, Logger } from '@nestjs/common';
import {
  OnStripeEvent,
  getEventObject,
  type TypedStripeEvent,
} from '@neststripe/kit';

@Injectable()
export class CheckoutHandlers {
  private readonly logger = new Logger(CheckoutHandlers.name);

  @OnStripeEvent('checkout.session.completed')
  onCheckoutCompleted(event: TypedStripeEvent<'checkout.session.completed'>) {
    const session = getEventObject(event);
    this.logger.log(`Checkout completed for order ${session.metadata?.orderId ?? session.id}`);
  }
}
