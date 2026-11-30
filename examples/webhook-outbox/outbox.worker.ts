import { Injectable, Logger } from '@nestjs/common';
import type { StripeOutboxStore } from './outbox.types';

function nextRetryAt(attempts: number): Date {
  const delayMs = Math.min(60_000, 500 * 2 ** Math.max(0, attempts - 1));
  return new Date(Date.now() + delayMs);
}

@Injectable()
export class StripeOutboxWorker {
  private readonly logger = new Logger(StripeOutboxWorker.name);

  constructor(private readonly outbox: StripeOutboxStore) {}

  async processBatch(
    handle: (eventType: string, payload: unknown) => Promise<void>,
    limit = 20,
  ): Promise<void> {
    const batch = await this.outbox.claimBatch(limit);
    for (const row of batch) {
      try {
        await handle(row.eventType, row.payload);
        await this.outbox.markProcessed(row.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await this.outbox.markFailed(row.id, message, nextRetryAt(row.attempts));
        this.logger.error(`Outbox item ${row.id} failed: ${message}`);
      }
    }
  }
}
