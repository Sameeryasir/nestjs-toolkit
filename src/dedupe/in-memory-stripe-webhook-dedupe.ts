import { Injectable } from '@nestjs/common';
import type { StripeWebhookDedupeStore } from '../interfaces/stripe-webhook-dedupe.interface';

@Injectable()
export class InMemoryStripeWebhookDedupe implements StripeWebhookDedupeStore {
  private readonly seen = new Set<string>();

  isProcessed(eventId: string): boolean {
    return this.seen.has(eventId);
  }

  markProcessed(eventId: string): void {
    this.seen.add(eventId);
  }

  clear(): void {
    this.seen.clear();
  }
}
