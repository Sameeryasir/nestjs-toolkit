export interface StripeWebhookDedupeStore {
  isProcessed(eventId: string): boolean | Promise<boolean>;
  markProcessed(eventId: string, eventType?: string): void | Promise<void>;
}
