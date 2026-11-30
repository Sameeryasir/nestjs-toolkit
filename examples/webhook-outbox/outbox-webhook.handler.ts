import { Injectable, Logger } from '@nestjs/common';
import {
  OnStripeEvent,
  toSafeStripeResponse,
  type TypedStripeEvent,
} from '@neststripe/kit';
import type { StripeOutboxStore } from './outbox.types';

@Injectable()
export class OutboxWebhookHandler {
  private readonly logger = new Logger(OutboxWebhookHandler.name);

  constructor(private readonly outbox: StripeOutboxStore) {}

  @OnStripeEvent('*')
  async accept(event: TypedStripeEvent) {
    await this.outbox.enqueue({
      eventId: event.id,
      eventType: event.type,
      payload: toSafeStripeResponse(event),
    });
    this.logger.log(`Queued Stripe event ${event.id} (${event.type})`);
  }
}
