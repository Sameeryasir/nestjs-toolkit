import { Injectable } from '@nestjs/common';
import type { StripeWebhookDedupeStore } from '../interfaces/stripe-webhook-dedupe.interface';

export interface PrismaStripeWebhookEventDelegate {
  findUnique(args: {
    where: { eventId: string };
  }): Promise<{ eventId: string } | null>;
  create(args: {
    data: { eventId: string; eventType?: string | null };
  }): Promise<unknown>;
}

export interface PrismaStripeWebhookDedupeClient {
  stripeWebhookEvent: PrismaStripeWebhookEventDelegate;
}

@Injectable()
export class PrismaStripeWebhookDedupe implements StripeWebhookDedupeStore {
  constructor(private readonly prisma: PrismaStripeWebhookDedupeClient) {}

  async isProcessed(eventId: string): Promise<boolean> {
    const row = await this.prisma.stripeWebhookEvent.findUnique({
      where: { eventId },
    });
    return row != null;
  }

  async markProcessed(eventId: string, eventType?: string): Promise<void> {
    try {
      await this.prisma.stripeWebhookEvent.create({
        data: { eventId, eventType: eventType ?? null },
      });
    } catch {}
  }
}
