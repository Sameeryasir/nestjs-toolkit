export type StripeOutboxStatus = 'pending' | 'processing' | 'processed' | 'failed';

export interface StripeOutboxRecord {
  id: string;
  eventId: string;
  eventType: string;
  payload: unknown;
  status: StripeOutboxStatus;
  attempts: number;
  availableAt: Date;
  lastError?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StripeOutboxStore {
  enqueue(input: {
    eventId: string;
    eventType: string;
    payload: unknown;
  }): Promise<StripeOutboxRecord>;
  claimBatch(limit: number): Promise<StripeOutboxRecord[]>;
  markProcessed(id: string): Promise<void>;
  markFailed(id: string, error: string, retryAt: Date): Promise<void>;
}
