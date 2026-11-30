import type { StripeOutboxRecord, StripeOutboxStore } from './outbox.types';

export class MemoryStripeOutboxStore implements StripeOutboxStore {
  private readonly rows = new Map<string, StripeOutboxRecord>();

  async enqueue(input: {
    eventId: string;
    eventType: string;
    payload: unknown;
  }): Promise<StripeOutboxRecord> {
    const existing = [...this.rows.values()].find((row) => row.eventId === input.eventId);
    if (existing) return existing;

    const now = new Date();
    const row: StripeOutboxRecord = {
      id: `outbox_${input.eventId}`,
      eventId: input.eventId,
      eventType: input.eventType,
      payload: input.payload,
      status: 'pending',
      attempts: 0,
      availableAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(row.id, row);
    return row;
  }

  async claimBatch(limit: number): Promise<StripeOutboxRecord[]> {
    const now = Date.now();
    const claimed: StripeOutboxRecord[] = [];
    for (const row of this.rows.values()) {
      if (claimed.length >= limit) break;
      if (row.status !== 'pending' && row.status !== 'failed') continue;
      if (row.availableAt.getTime() > now) continue;
      row.status = 'processing';
      row.attempts += 1;
      row.updatedAt = new Date();
      claimed.push(row);
    }
    return claimed;
  }

  async markProcessed(id: string): Promise<void> {
    const row = this.rows.get(id);
    if (!row) return;
    row.status = 'processed';
    row.updatedAt = new Date();
    row.lastError = null;
  }

  async markFailed(id: string, error: string, retryAt: Date): Promise<void> {
    const row = this.rows.get(id);
    if (!row) return;
    row.status = 'failed';
    row.lastError = error;
    row.availableAt = retryAt;
    row.updatedAt = new Date();
  }
}
