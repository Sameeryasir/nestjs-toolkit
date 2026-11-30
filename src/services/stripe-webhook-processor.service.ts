import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Stripe from 'stripe';
import { StripeEventDispatcher } from '../events/stripe-event.dispatcher';
import type { StripeModuleOptions } from '../interfaces/stripe-options.interface';
import type { StripeWebhookEventStore } from '../interfaces/stripe-webhook-event-store.interface';
import {
  STRIPE_OPTIONS,
  STRIPE_WEBHOOK_EVENT_STORE,
  STRIPE_WEBHOOK_QUEUE,
} from '../stripe.constants';
import type { StripeWebhookQueuePort } from '../queue/stripe-webhook-queue.port';
import { StripeObservabilityService } from '../observability/stripe-observability.service';
import type { StripeWebhookMetric } from '../interfaces/stripe-observability.interface';

export interface StripeWebhookProcessResult {
  received: true;
  eventId: string;
  duplicate: boolean;
  busy?: boolean;
  queued?: boolean;
  deferred?: boolean;
}

@Injectable()
export class StripeWebhookProcessor {
  private readonly logger = new Logger(StripeWebhookProcessor.name);

  constructor(
    private readonly dispatcher: StripeEventDispatcher,
    @Inject(STRIPE_OPTIONS) private readonly options: StripeModuleOptions,
    @Optional()
    @Inject(STRIPE_WEBHOOK_EVENT_STORE)
    private readonly store?: StripeWebhookEventStore | null,
    @Optional()
    @Inject(STRIPE_WEBHOOK_QUEUE)
    private readonly queue?: StripeWebhookQueuePort | null,
    @Optional() private readonly observability?: StripeObservabilityService,
  ) {}

  async processVerifiedEvent(event: Stripe.Event): Promise<StripeWebhookProcessResult> {
    const started = Date.now();
    try {
      const result = await this.processVerifiedEventInner(event);
      this.observe(event.type, this.outcomeFromResult(result), Date.now() - started);
      return result;
    } catch (error) {
      this.observe(event.type, 'failed', Date.now() - started);
      throw error;
    }
  }

  async runClaimedHandlers(event: Stripe.Event, claimToken: string): Promise<void> {
    if (!this.store) {
      await this.dispatcher.dispatch(event);
      return;
    }

    try {
      await this.dispatcher.dispatch(event);
      await this.store.completeEvent(event.id, claimToken);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.store.failEvent(event.id, claimToken, message, { retryable: true });
      throw error;
    }
  }

  async reclaimExpired(): Promise<number> {
    if (!this.store?.reclaimExpired) return 0;
    const rows = await this.store.reclaimExpired();
    return rows.length;
  }

  private async processVerifiedEventInner(
    event: Stripe.Event,
  ): Promise<StripeWebhookProcessResult> {
    if (!this.store) {
      await this.dispatcher.dispatch(event);
      return { received: true, eventId: event.id, duplicate: false };
    }

    const claim = await this.store.claimEvent({
      eventId: event.id,
      eventType: event.type,
      payload: event,
    });

    if (claim.outcome === 'duplicate') {
      return { received: true, eventId: event.id, duplicate: true };
    }

    if (claim.outcome === 'busy') {
      return { received: true, eventId: event.id, duplicate: true, busy: true };
    }

    const ackMode = this.options.webhook?.ackMode ?? 'after-handlers';
    const queueEnabled = this.options.webhookQueue?.enabled === true && !!this.queue;

    if (queueEnabled) {
      await this.queue!.enqueue({
        event,
        claimToken: claim.claimToken,
      });
      return {
        received: true,
        eventId: event.id,
        duplicate: false,
        queued: true,
      };
    }

    if (ackMode === 'after-claim') {
      void this.runClaimedHandlers(event, claim.claimToken).catch((error) => {
        const detail = error instanceof Error ? error.message : String(error);
        this.logger.error(`Deferred webhook handler failed for ${event.id}: ${detail}`);
      });
      return {
        received: true,
        eventId: event.id,
        duplicate: false,
        deferred: true,
      };
    }

    await this.runClaimedHandlers(event, claim.claimToken);
    return { received: true, eventId: event.id, duplicate: false };
  }

  private outcomeFromResult(
    result: StripeWebhookProcessResult,
  ): StripeWebhookMetric['outcome'] {
    if (result.busy) return 'busy';
    if (result.duplicate) return 'duplicate';
    if (result.queued) return 'queued';
    if (result.deferred) return 'deferred';
    return 'processed';
  }

  private observe(
    eventType: string,
    outcome: StripeWebhookMetric['outcome'],
    durationMs: number,
  ): void {
    this.observability?.recordWebhook({ eventType, outcome, durationMs });
  }
}
