export class StripeWebhookEventEntity {
  eventId!: string;
  eventType?: string | null;
  createdAt?: Date;
}
