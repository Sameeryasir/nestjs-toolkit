import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { StripeWebhookEventStore } from '../interfaces/stripe-webhook-event-store.interface';
import {
  StripeWebhookProcessingStatus,
  type StripeWebhookClaimOptions,
  type StripeWebhookClaimResult,
  type StripeWebhookEventRecord,
  type StripeWebhookFailOptions,
} from './stripe-webhook-processing.states';

@Injectable()
export class InMemoryStripeWebhookEventStore implements StripeWebhookEventStore {
  private readonly records = new Map<string, StripeWebhookEventRecord>();
  private chain: Promise<unknown> = Promise.resolve();

  private withLock<T>(fn: () => T | Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  claimEvent(
    input: { eventId: string; eventType: string; payload?: unknown },
    options: StripeWebhookClaimOptions = {},
  ): Promise<StripeWebhookClaimResult> {
    return this.withLock(() => {
      const existing = this.records.get(input.eventId);
      const now = Date.now();
      const lockTimeoutMs = options.lockTimeoutMs ?? 60_000;

      if (existing?.status === StripeWebhookProcessingStatus.COMPLETED) {
        return { outcome: 'duplicate', record: existing };
      }

      if (
        !options.force &&
        existing &&
        existing.lockedUntil &&
        existing.lockedUntil.getTime() > now &&
        (existing.status === StripeWebhookProcessingStatus.PROCESSING ||
          existing.status === StripeWebhookProcessingStatus.FAILED)
      ) {
        return { outcome: 'busy', record: existing };
      }

      const claimToken = randomUUID();
      const attempts = (existing?.attempts ?? 0) + 1;
      const record: StripeWebhookEventRecord = {
        eventId: input.eventId,
        eventType: input.eventType,
        status: StripeWebhookProcessingStatus.PROCESSING,
        claimToken,
        attempts,
        lockedUntil: new Date(now + lockTimeoutMs),
        lastError: existing?.lastError ?? null,
        payload: input.payload ?? existing?.payload ?? null,
        createdAt: existing?.createdAt ?? new Date(now),
        updatedAt: new Date(now),
      };
      this.records.set(input.eventId, record);
      return { outcome: 'claimed', record, claimToken };
    });
  }

  completeEvent(eventId: string, claimToken: string): Promise<StripeWebhookEventRecord> {
    return this.withLock(() => {
      const record = this.requireOwned(eventId, claimToken);
      record.status = StripeWebhookProcessingStatus.COMPLETED;
      record.claimToken = null;
      record.lockedUntil = null;
      record.lastError = null;
      record.updatedAt = new Date();
      this.records.set(eventId, record);
      return record;
    });
  }

  failEvent(
    eventId: string,
    claimToken: string,
    error: string,
    options: StripeWebhookFailOptions = {},
  ): Promise<StripeWebhookEventRecord> {
    return this.withLock(() => {
      const record = this.requireOwned(eventId, claimToken);
      const maxAttempts = options.maxAttempts ?? 8;
      const retryable = options.retryable !== false && record.attempts < maxAttempts;
      record.status = StripeWebhookProcessingStatus.FAILED;
      record.lastError = error;
      record.claimToken = null;
      record.lockedUntil = retryable
        ? new Date(Date.now() + (options.retryDelayMs ?? 1000 * 2 ** Math.min(record.attempts, 6)))
        : null;
      record.updatedAt = new Date();
      this.records.set(eventId, record);
      return record;
    });
  }

  async getEvent(eventId: string): Promise<StripeWebhookEventRecord | null> {
    return this.records.get(eventId) ?? null;
  }

  async listEvents(filter?: {
    status?: StripeWebhookProcessingStatus | StripeWebhookProcessingStatus[];
    limit?: number;
  }): Promise<StripeWebhookEventRecord[]> {
    const statuses = filter?.status
      ? Array.isArray(filter.status)
        ? filter.status
        : [filter.status]
      : null;
    let rows = [...this.records.values()];
    if (statuses) rows = rows.filter((row) => statuses.includes(row.status));
    return rows.slice(0, filter?.limit ?? 100);
  }

  reclaimExpired(options: StripeWebhookClaimOptions = {}): Promise<StripeWebhookEventRecord[]> {
    return this.withLock(() => {
      const now = Date.now();
      const reclaimed: StripeWebhookEventRecord[] = [];
      for (const record of this.records.values()) {
        if (
          record.status === StripeWebhookProcessingStatus.PROCESSING &&
          record.lockedUntil &&
          record.lockedUntil.getTime() <= now
        ) {
          record.status = StripeWebhookProcessingStatus.FAILED;
          record.lastError = record.lastError ?? 'lock_expired';
          record.claimToken = null;
          record.lockedUntil = new Date(now + (options.lockTimeoutMs ?? 0));
          record.updatedAt = new Date(now);
          reclaimed.push({ ...record });
        }
      }
      return reclaimed;
    });
  }

  clear(): void {
    this.records.clear();
  }

  private requireOwned(eventId: string, claimToken: string): StripeWebhookEventRecord {
    const record = this.records.get(eventId);
    if (!record) throw new Error(`Webhook event ${eventId} not found`);
    if (record.claimToken !== claimToken) {
      throw new Error(`Invalid claim token for webhook event ${eventId}`);
    }
    return record;
  }
}
