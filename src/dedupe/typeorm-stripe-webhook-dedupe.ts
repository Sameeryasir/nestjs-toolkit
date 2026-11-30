import { Injectable } from '@nestjs/common';
import type { StripeWebhookDedupeStore } from '../interfaces/stripe-webhook-dedupe.interface';

export interface TypeOrmStripeWebhookEventEntity {
  eventId: string;
  eventType?: string | null;
}

export interface TypeOrmStripeWebhookDedupeRepository {
  findOneBy(where: { eventId: string }): Promise<TypeOrmStripeWebhookEventEntity | null>;
  save(
    entity: TypeOrmStripeWebhookEventEntity,
  ): Promise<TypeOrmStripeWebhookEventEntity>;
}

@Injectable()
export class TypeOrmStripeWebhookDedupe implements StripeWebhookDedupeStore {
  constructor(private readonly repository: TypeOrmStripeWebhookDedupeRepository) {}

  async isProcessed(eventId: string): Promise<boolean> {
    const row = await this.repository.findOneBy({ eventId });
    return row != null;
  }

  async markProcessed(eventId: string, eventType?: string): Promise<void> {
    try {
      await this.repository.save({ eventId, eventType: eventType ?? null });
    } catch {}
  }
}
