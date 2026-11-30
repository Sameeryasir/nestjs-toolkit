export type AtomicStripeWebhookEventRow = {
  eventId: string;
  eventType: string;
  status: string;
  claimToken: string | null;
  attempts: number;
  lockedUntil: Date | null;
  lastError: string | null;
  payload: unknown | null;
  createdAt: Date;
  updatedAt: Date;
};
