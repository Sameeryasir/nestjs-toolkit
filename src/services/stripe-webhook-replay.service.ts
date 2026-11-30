import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Stripe from 'stripe';
import type { StripeWebhookEventStore } from '../interfaces/stripe-webhook-event-store.interface';
import {
  StripeWebhookProcessingStatus,
  type StripeWebhookEventRecord,
} from '../dedupe/stripe-webhook-processing.states';
import { STRIPE_WEBHOOK_EVENT_STORE } from '../stripe.constants';
import { StripeWebhookProcessor } from './stripe-webhook-processor.service';

export interface StripeWebhookReplayResult {
  eventId: string;
  outcome: 'replayed' | 'skipped' | 'not_found' | 'busy';
  record?: StripeWebhookEventRecord;
  error?: string;
}

@Injectable()
export class StripeWebhookReplayService {
  private readonly logger = new Logger(StripeWebhookReplayService.name);
  private readonly inFlight = new Set<string>();

  constructor(
    private readonly processor: StripeWebhookProcessor,
    @Optional()
    @Inject(STRIPE_WEBHOOK_EVENT_STORE)
    private readonly store?: StripeWebhookEventStore | null,
  ) {}

  async listFailed(limit = 50): Promise<StripeWebhookEventRecord[]> {
    if (!this.store) return [];
    return this.store.listEvents({
      status: StripeWebhookProcessingStatus.FAILED,
      limit,
    });
  }

  async replay(eventId: string): Promise<StripeWebhookReplayResult> {
    if (!this.store) {
      return { eventId, outcome: 'not_found', error: 'No webhook event store configured' };
    }

    if (this.inFlight.has(eventId)) {
      return { eventId, outcome: 'busy' };
    }

    const existing = await this.store.getEvent(eventId);
    if (!existing) {
      return { eventId, outcome: 'not_found' };
    }

    if (existing.status === StripeWebhookProcessingStatus.COMPLETED) {
      return { eventId, outcome: 'skipped', record: existing };
    }

    if (
      existing.status === StripeWebhookProcessingStatus.PROCESSING &&
      existing.lockedUntil &&
      existing.lockedUntil.getTime() > Date.now()
    ) {
      return { eventId, outcome: 'busy', record: existing };
    }

    const event = this.asStripeEvent(existing);
    if (!event) {
      return {
        eventId,
        outcome: 'skipped',
        record: existing,
        error: 'Stored payload is not a Stripe event; cannot replay',
      };
    }

    this.inFlight.add(eventId);
    try {
      const claim = await this.store.claimEvent(
        {
          eventId: event.id,
          eventType: event.type,
          payload: event,
        },
        { force: true },
      );

      if (claim.outcome === 'duplicate') {
        return { eventId, outcome: 'skipped', record: claim.record };
      }
      if (claim.outcome === 'busy') {
        return { eventId, outcome: 'busy', record: claim.record };
      }

      await this.processor.runClaimedHandlers(event, claim.claimToken);
      const record = await this.store.getEvent(eventId);
      return { eventId, outcome: 'replayed', record: record ?? undefined };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Replay failed for ${eventId}: ${message}`);
      const record = await this.store.getEvent(eventId);
      return { eventId, outcome: 'replayed', record: record ?? undefined, error: message };
    } finally {
      this.inFlight.delete(eventId);
    }
  }

  async replayFailed(limit = 20): Promise<StripeWebhookReplayResult[]> {
    const failed = await this.listFailed(limit);
    const results: StripeWebhookReplayResult[] = [];
    for (const row of failed) {
      results.push(await this.replay(row.eventId));
    }
    return results;
  }

  private asStripeEvent(record: StripeWebhookEventRecord): Stripe.Event | null {
    const payload = record.payload;
    if (!payload || typeof payload !== 'object') return null;
    const candidate = payload as Partial<Stripe.Event>;
    if (typeof candidate.id !== 'string' || typeof candidate.type !== 'string') return null;
    if (candidate.object !== 'event') return null;
    return candidate as Stripe.Event;
  }
}
