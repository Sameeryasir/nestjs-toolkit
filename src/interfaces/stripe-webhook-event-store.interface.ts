import type {
  StripeWebhookClaimOptions,
  StripeWebhookClaimResult,
  StripeWebhookEventRecord,
  StripeWebhookFailOptions,
  StripeWebhookProcessingStatus,
} from '../dedupe/stripe-webhook-processing.states';

export interface StripeWebhookEventStore {
  claimEvent(
    input: {
      eventId: string;
      eventType: string;
      payload?: unknown;
    },
    options?: StripeWebhookClaimOptions,
  ): Promise<StripeWebhookClaimResult>;

  completeEvent(eventId: string, claimToken: string): Promise<StripeWebhookEventRecord>;

  failEvent(
    eventId: string,
    claimToken: string,
    error: string,
    options?: StripeWebhookFailOptions,
  ): Promise<StripeWebhookEventRecord>;

  getEvent(eventId: string): Promise<StripeWebhookEventRecord | null>;

  listEvents(filter?: {
    status?: StripeWebhookProcessingStatus | StripeWebhookProcessingStatus[];
    limit?: number;
  }): Promise<StripeWebhookEventRecord[]>;

  reclaimExpired(options?: StripeWebhookClaimOptions): Promise<StripeWebhookEventRecord[]>;
}
