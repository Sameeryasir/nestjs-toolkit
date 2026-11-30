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

export interface StripeRedisEventStoreClient {
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    expiryMode?: string,
    ttl?: number,
    condition?: string,
  ): Promise<string | null | unknown>;
  del?(key: string): Promise<unknown>;
  eval?(
    script: string,
    numKeys: number,
    ...args: Array<string | number>
  ): Promise<unknown>;
  keys?(pattern: string): Promise<string[]>;
}

export interface RedisStripeWebhookEventStoreOptions {
  keyPrefix?: string;
  retentionSeconds?: number;
  lockTimeoutMs?: number;
  maxAttempts?: number;
}

@Injectable()
export class RedisStripeWebhookEventStore implements StripeWebhookEventStore {
  private readonly prefix: string;
  private readonly retentionSeconds: number;
  private readonly defaultLockTimeoutMs: number;
  private readonly maxAttempts: number;

  constructor(
    private readonly redis: StripeRedisEventStoreClient,
    options: RedisStripeWebhookEventStoreOptions = {},
  ) {
    this.prefix = options.keyPrefix ?? 'nestjs-stripe:evt:';
    this.retentionSeconds = options.retentionSeconds ?? 60 * 60 * 24 * 14;
    this.defaultLockTimeoutMs = options.lockTimeoutMs ?? 60_000;
    this.maxAttempts = options.maxAttempts ?? 8;
  }

  async claimEvent(
    input: { eventId: string; eventType: string; payload?: unknown },
    options: StripeWebhookClaimOptions = {},
  ): Promise<StripeWebhookClaimResult> {
    const key = this.prefix + input.eventId;
    const now = Date.now();
    const lockTimeoutMs = options.lockTimeoutMs ?? this.defaultLockTimeoutMs;
    const claimToken = randomUUID();
    const existingRaw = await this.redis.get(key);
    const existing = existingRaw ? this.parse(existingRaw) : null;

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

    const record: StripeWebhookEventRecord = {
      eventId: input.eventId,
      eventType: input.eventType,
      status: StripeWebhookProcessingStatus.PROCESSING,
      claimToken,
      attempts: (existing?.attempts ?? 0) + 1,
      lockedUntil: new Date(now + lockTimeoutMs),
      lastError: existing?.lastError ?? null,
      payload: input.payload ?? existing?.payload ?? null,
      createdAt: existing?.createdAt ?? new Date(now),
      updatedAt: new Date(now),
    };

    if (!existing) {
      const created = await this.redis.set(
        key,
        JSON.stringify(this.serialize(record)),
        'EX',
        this.retentionSeconds,
        'NX',
      );
      if (created === null || created === undefined || created === false) {
        const raced = await this.getEvent(input.eventId);
        if (raced?.status === StripeWebhookProcessingStatus.COMPLETED) {
          return { outcome: 'duplicate', record: raced };
        }
        if (
          raced?.status === StripeWebhookProcessingStatus.PROCESSING &&
          raced.lockedUntil &&
          raced.lockedUntil.getTime() > Date.now()
        ) {
          return { outcome: 'busy', record: raced };
        }
        return this.claimEvent(input, options);
      }
      return { outcome: 'claimed', record, claimToken };
    }

    if (existing.claimToken) {
      const updated = await this.compareAndSet(key, existing, record);
      if (!updated) {
        const raced = await this.getEvent(input.eventId);
        if (!raced) return this.claimEvent(input, options);
        if (raced.status === StripeWebhookProcessingStatus.COMPLETED) {
          return { outcome: 'duplicate', record: raced };
        }
        return { outcome: 'busy', record: raced };
      }
      return { outcome: 'claimed', record, claimToken };
    }

    await this.redis.set(
      key,
      JSON.stringify(this.serialize(record)),
      'EX',
      this.retentionSeconds,
    );
    return { outcome: 'claimed', record, claimToken };
  }

  async completeEvent(eventId: string, claimToken: string): Promise<StripeWebhookEventRecord> {
    const existing = await this.requireOwned(eventId, claimToken);
    const completed: StripeWebhookEventRecord = {
      ...existing,
      status: StripeWebhookProcessingStatus.COMPLETED,
      claimToken: null,
      lockedUntil: null,
      lastError: null,
      updatedAt: new Date(),
    };
    const ok = await this.compareAndSet(this.prefix + eventId, existing, completed);
    if (!ok) throw new Error(`Failed to complete webhook event ${eventId}`);
    return completed;
  }

  async failEvent(
    eventId: string,
    claimToken: string,
    error: string,
    options: StripeWebhookFailOptions = {},
  ): Promise<StripeWebhookEventRecord> {
    const existing = await this.requireOwned(eventId, claimToken);
    const maxAttempts = options.maxAttempts ?? this.maxAttempts;
    const retryable = options.retryable !== false && existing.attempts < maxAttempts;
    const failed: StripeWebhookEventRecord = {
      ...existing,
      status: StripeWebhookProcessingStatus.FAILED,
      claimToken: null,
      lastError: error,
      lockedUntil: retryable
        ? new Date(Date.now() + (options.retryDelayMs ?? 1000 * 2 ** Math.min(existing.attempts, 6)))
        : null,
      updatedAt: new Date(),
    };
    const ok = await this.compareAndSet(this.prefix + eventId, existing, failed);
    if (!ok) throw new Error(`Failed to fail webhook event ${eventId}`);
    return failed;
  }

  async getEvent(eventId: string): Promise<StripeWebhookEventRecord | null> {
    const raw = await this.redis.get(this.prefix + eventId);
    return raw ? this.parse(raw) : null;
  }

  async listEvents(filter?: {
    status?: StripeWebhookProcessingStatus | StripeWebhookProcessingStatus[];
    limit?: number;
  }): Promise<StripeWebhookEventRecord[]> {
    if (!this.redis.keys) return [];
    const keys = await this.redis.keys(this.prefix + '*');
    const statuses = filter?.status
      ? Array.isArray(filter.status)
        ? filter.status
        : [filter.status]
      : null;
    const rows: StripeWebhookEventRecord[] = [];
    for (const key of keys) {
      const raw = await this.redis.get(key);
      if (!raw) continue;
      const row = this.parse(raw);
      if (statuses && !statuses.includes(row.status)) continue;
      rows.push(row);
      if (rows.length >= (filter?.limit ?? 100)) break;
    }
    return rows;
  }

  async reclaimExpired(): Promise<StripeWebhookEventRecord[]> {
    const rows = await this.listEvents({
      status: StripeWebhookProcessingStatus.PROCESSING,
      limit: 500,
    });
    const now = Date.now();
    const reclaimed: StripeWebhookEventRecord[] = [];
    for (const row of rows) {
      if (row.lockedUntil && row.lockedUntil.getTime() <= now && row.claimToken) {
        const failed = await this.failEvent(row.eventId, row.claimToken, 'lock_expired', {
          retryable: true,
          retryDelayMs: 0,
        }).catch(() => null);
        if (failed) reclaimed.push(failed);
      }
    }
    return reclaimed;
  }

  private async requireOwned(
    eventId: string,
    claimToken: string,
  ): Promise<StripeWebhookEventRecord> {
    const existing = await this.getEvent(eventId);
    if (!existing) throw new Error(`Webhook event ${eventId} not found`);
    if (existing.claimToken !== claimToken) {
      throw new Error(`Invalid claim token for webhook event ${eventId}`);
    }
    return existing;
  }

  private async compareAndSet(
    key: string,
    expected: StripeWebhookEventRecord,
    next: StripeWebhookEventRecord,
  ): Promise<boolean> {
    if (this.redis.eval) {
      const script = `
        local current = redis.call('GET', KEYS[1])
        if not current then return 0 end
        if cjson.decode(current)['claimToken'] ~= ARGV[1] then return 0 end
        redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
        return 1
      `;
      const result = await this.redis.eval(
        script,
        1,
        key,
        expected.claimToken ?? '',
        JSON.stringify(this.serialize(next)),
        this.retentionSeconds,
      );
      return result === 1 || result === '1';
    }

    const current = await this.getEvent(expected.eventId);
    if (!current || current.claimToken !== expected.claimToken) return false;
    await this.redis.set(
      key,
      JSON.stringify(this.serialize(next)),
      'EX',
      this.retentionSeconds,
    );
    return true;
  }

  private serialize(record: StripeWebhookEventRecord) {
    return {
      ...record,
      lockedUntil: record.lockedUntil ? record.lockedUntil.toISOString() : null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private parse(raw: string): StripeWebhookEventRecord {
    const data = JSON.parse(raw) as Omit<
      StripeWebhookEventRecord,
      'lockedUntil' | 'createdAt' | 'updatedAt'
    > & {
      lockedUntil: string | null;
      createdAt: string;
      updatedAt: string;
    };
    return {
      ...data,
      lockedUntil: data.lockedUntil ? new Date(data.lockedUntil) : null,
      createdAt: new Date(data.createdAt),
      updatedAt: new Date(data.updatedAt),
    };
  }
}
