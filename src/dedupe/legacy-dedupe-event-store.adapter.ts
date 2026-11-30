import { createHash, randomUUID } from 'node:crypto';
import type { StripeWebhookDedupeStore } from '../interfaces/stripe-webhook-dedupe.interface';
import type { StripeWebhookEventStore } from '../interfaces/stripe-webhook-event-store.interface';
import {
  StripeWebhookProcessingStatus,
  type StripeWebhookClaimOptions,
  type StripeWebhookClaimResult,
  type StripeWebhookEventRecord,
  type StripeWebhookFailOptions,
} from './stripe-webhook-processing.states';

export class LegacyDedupeEventStoreAdapter implements StripeWebhookEventStore {
  private readonly records = new Map<string, StripeWebhookEventRecord>();

  constructor(private readonly legacy: StripeWebhookDedupeStore) {}

  async claimEvent(
    input: { eventId: string; eventType: string; payload?: unknown },
    options: StripeWebhookClaimOptions = {},
  ): Promise<StripeWebhookClaimResult> {
    if (await this.legacy.isProcessed(input.eventId)) {
      const existing =
        this.records.get(input.eventId) ??
        this.synthetic(input.eventId, input.eventType, StripeWebhookProcessingStatus.COMPLETED);
      return { outcome: 'duplicate', record: existing };
    }

    const now = new Date();
    const claimToken = randomUUID();
    const lockTimeoutMs = options.lockTimeoutMs ?? 60_000;
    const record: StripeWebhookEventRecord = {
      eventId: input.eventId,
      eventType: input.eventType,
      status: StripeWebhookProcessingStatus.PROCESSING,
      claimToken,
      attempts: 1,
      lockedUntil: new Date(now.getTime() + lockTimeoutMs),
      lastError: null,
      payload: input.payload ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.records.set(input.eventId, record);
    return { outcome: 'claimed', record, claimToken };
  }

  async completeEvent(eventId: string, claimToken: string): Promise<StripeWebhookEventRecord> {
    const record = this.requireOwned(eventId, claimToken);
    await this.legacy.markProcessed(eventId, record.eventType);
    record.status = StripeWebhookProcessingStatus.COMPLETED;
    record.claimToken = null;
    record.lockedUntil = null;
    record.updatedAt = new Date();
    this.records.set(eventId, record);
    return record;
  }

  async failEvent(
    eventId: string,
    claimToken: string,
    error: string,
    options: StripeWebhookFailOptions = {},
  ): Promise<StripeWebhookEventRecord> {
    const record = this.requireOwned(eventId, claimToken);
    record.status = StripeWebhookProcessingStatus.FAILED;
    record.lastError = error;
    record.claimToken = null;
    record.lockedUntil = options.retryable
      ? new Date(Date.now() + (options.retryDelayMs ?? 1000))
      : null;
    record.updatedAt = new Date();
    this.records.set(eventId, record);
    return record;
  }

  async getEvent(eventId: string): Promise<StripeWebhookEventRecord | null> {
    if (this.records.has(eventId)) return this.records.get(eventId) ?? null;
    if (await this.legacy.isProcessed(eventId)) {
      return this.synthetic(eventId, 'unknown', StripeWebhookProcessingStatus.COMPLETED);
    }
    return null;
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

  async reclaimExpired(): Promise<StripeWebhookEventRecord[]> {
    const now = Date.now();
    const reclaimed: StripeWebhookEventRecord[] = [];
    for (const record of this.records.values()) {
      if (
        record.status === StripeWebhookProcessingStatus.PROCESSING &&
        record.lockedUntil &&
        record.lockedUntil.getTime() <= now
      ) {
        record.status = StripeWebhookProcessingStatus.FAILED;
        record.claimToken = null;
        record.lastError = record.lastError ?? 'lock_expired';
        record.updatedAt = new Date();
        reclaimed.push(record);
      }
    }
    return reclaimed;
  }

  private requireOwned(eventId: string, claimToken: string): StripeWebhookEventRecord {
    const record = this.records.get(eventId);
    if (!record) {
      throw new Error(`Webhook event ${eventId} not found`);
    }
    if (record.claimToken !== claimToken) {
      throw new Error(`Invalid claim token for webhook event ${eventId}`);
    }
    return record;
  }

  private synthetic(
    eventId: string,
    eventType: string,
    status: StripeWebhookProcessingStatus,
  ): StripeWebhookEventRecord {
    const now = new Date();
    return {
      eventId,
      eventType,
      status,
      claimToken: null,
      attempts: 1,
      lockedUntil: null,
      lastError: null,
      payload: null,
      createdAt: now,
      updatedAt: now,
    };
  }
}

export function legacyAdapterFingerprint(eventId: string): string {
  return createHash('sha256').update(eventId).digest('hex').slice(0, 12);
}
