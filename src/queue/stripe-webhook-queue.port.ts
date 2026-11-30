import type Stripe from 'stripe';

export interface StripeWebhookQueueJob {
  event: Stripe.Event;
  claimToken: string;
}

export interface StripeWebhookQueuePort {
  enqueue(job: StripeWebhookQueueJob): Promise<void>;
  close?(): Promise<void>;
}
