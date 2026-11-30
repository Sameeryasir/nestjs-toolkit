export enum StripeWebhookProcessingStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export interface StripeWebhookEventRecord {
  eventId: string;
  eventType: string;
  status: StripeWebhookProcessingStatus;
  claimToken: string | null;
  attempts: number;
  lockedUntil: Date | null;
  lastError: string | null;
  payload: unknown | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StripeWebhookClaimOptions {
  lockTimeoutMs?: number;
  workerId?: string;
  force?: boolean;
}

export type StripeWebhookClaimResult =
  | {
      outcome: 'claimed';
      record: StripeWebhookEventRecord;
      claimToken: string;
    }
  | {
      outcome: 'duplicate';
      record: StripeWebhookEventRecord;
    }
  | {
      outcome: 'busy';
      record: StripeWebhookEventRecord;
    };

export interface StripeWebhookFailOptions {
  retryable?: boolean;
  retryDelayMs?: number;
  maxAttempts?: number;
}
