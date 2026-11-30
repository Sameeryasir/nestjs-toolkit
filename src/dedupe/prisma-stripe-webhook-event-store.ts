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

export interface PrismaAtomicWebhookEventRow {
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
}

export interface PrismaAtomicWebhookEventDelegate {
  findUnique(args: {
    where: { eventId: string };
  }): Promise<PrismaAtomicWebhookEventRow | null>;
  findMany(args: {
    where?: { status?: { in: string[] } };
    take?: number;
    orderBy?: { updatedAt: 'asc' | 'desc' };
  }): Promise<PrismaAtomicWebhookEventRow[]>;
  create(args: { data: PrismaAtomicWebhookEventRow }): Promise<PrismaAtomicWebhookEventRow>;
  updateMany(args: {
    where: {
      eventId: string;
      claimToken?: string | null;
      status?: string;
    };
    data: Partial<PrismaAtomicWebhookEventRow>;
  }): Promise<{ count: number }>;
}

export interface PrismaAtomicWebhookEventClient {
  stripeWebhookEvent: PrismaAtomicWebhookEventDelegate;
}

@Injectable()
export class PrismaStripeWebhookEventStore implements StripeWebhookEventStore {
  constructor(
    private readonly prisma: PrismaAtomicWebhookEventClient,
    private readonly maxAttempts = 8,
  ) {}

  async claimEvent(
    input: { eventId: string; eventType: string; payload?: unknown },
    options: StripeWebhookClaimOptions = {},
  ): Promise<StripeWebhookClaimResult> {
    const existing = await this.prisma.stripeWebhookEvent.findUnique({
      where: { eventId: input.eventId },
    });
    const now = Date.now();
    const lockTimeoutMs = options.lockTimeoutMs ?? 60_000;

    if (existing?.status === StripeWebhookProcessingStatus.COMPLETED) {
      return { outcome: 'duplicate', record: this.toRecord(existing) };
    }

    if (
      !options.force &&
      existing &&
      existing.lockedUntil &&
      existing.lockedUntil.getTime() > now &&
      (existing.status === StripeWebhookProcessingStatus.PROCESSING ||
        existing.status === StripeWebhookProcessingStatus.FAILED)
    ) {
      return { outcome: 'busy', record: this.toRecord(existing) };
    }

    const claimToken = randomUUID();
    if (!existing) {
      try {
        const created = await this.prisma.stripeWebhookEvent.create({
          data: {
            eventId: input.eventId,
            eventType: input.eventType,
            status: StripeWebhookProcessingStatus.PROCESSING,
            claimToken,
            attempts: 1,
            lockedUntil: new Date(now + lockTimeoutMs),
            lastError: null,
            payload: input.payload ?? null,
            createdAt: new Date(now),
            updatedAt: new Date(now),
          },
        });
        return { outcome: 'claimed', record: this.toRecord(created), claimToken };
      } catch {
        return this.claimEvent(input, options);
      }
    }

    const updated = await this.prisma.stripeWebhookEvent.updateMany({
      where: {
        eventId: input.eventId,
        claimToken: existing.claimToken,
        status: existing.status,
      },
      data: {
        status: StripeWebhookProcessingStatus.PROCESSING,
        claimToken,
        attempts: existing.attempts + 1,
        lockedUntil: new Date(now + lockTimeoutMs),
        eventType: input.eventType,
        payload: input.payload ?? existing.payload,
        updatedAt: new Date(now),
      },
    });

    if (updated.count !== 1) {
      const raced = await this.getEvent(input.eventId);
      if (!raced) return this.claimEvent(input, options);
      if (raced.status === StripeWebhookProcessingStatus.COMPLETED) {
        return { outcome: 'duplicate', record: raced };
      }
      return { outcome: 'busy', record: raced };
    }

    const record = await this.getEvent(input.eventId);
    if (!record) throw new Error('Claim succeeded but record missing');
    return { outcome: 'claimed', record, claimToken };
  }

  async completeEvent(eventId: string, claimToken: string): Promise<StripeWebhookEventRecord> {
    const updated = await this.prisma.stripeWebhookEvent.updateMany({
      where: { eventId, claimToken },
      data: {
        status: StripeWebhookProcessingStatus.COMPLETED,
        claimToken: null,
        lockedUntil: null,
        lastError: null,
        updatedAt: new Date(),
      },
    });
    if (updated.count !== 1) {
      throw new Error(`Invalid claim token for webhook event ${eventId}`);
    }
    const record = await this.getEvent(eventId);
    if (!record) throw new Error(`Webhook event ${eventId} not found`);
    return record;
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
    const updated = await this.prisma.stripeWebhookEvent.updateMany({
      where: { eventId, claimToken },
      data: {
        status: StripeWebhookProcessingStatus.FAILED,
        claimToken: null,
        lastError: error,
        lockedUntil: retryable
          ? new Date(Date.now() + (options.retryDelayMs ?? 1000 * 2 ** Math.min(existing.attempts, 6)))
          : null,
        updatedAt: new Date(),
      },
    });
    if (updated.count !== 1) {
      throw new Error(`Invalid claim token for webhook event ${eventId}`);
    }
    const record = await this.getEvent(eventId);
    if (!record) throw new Error(`Webhook event ${eventId} not found`);
    return record;
  }

  async getEvent(eventId: string): Promise<StripeWebhookEventRecord | null> {
    const row = await this.prisma.stripeWebhookEvent.findUnique({ where: { eventId } });
    return row ? this.toRecord(row) : null;
  }

  async listEvents(filter?: {
    status?: StripeWebhookProcessingStatus | StripeWebhookProcessingStatus[];
    limit?: number;
  }): Promise<StripeWebhookEventRecord[]> {
    const statuses = filter?.status
      ? Array.isArray(filter.status)
        ? filter.status
        : [filter.status]
      : undefined;
    const rows = await this.prisma.stripeWebhookEvent.findMany({
      where: statuses ? { status: { in: statuses } } : undefined,
      take: filter?.limit ?? 100,
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => this.toRecord(row));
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

  private async requireOwned(eventId: string, claimToken: string) {
    const existing = await this.getEvent(eventId);
    if (!existing) throw new Error(`Webhook event ${eventId} not found`);
    if (existing.claimToken !== claimToken) {
      throw new Error(`Invalid claim token for webhook event ${eventId}`);
    }
    return existing;
  }

  private toRecord(row: PrismaAtomicWebhookEventRow): StripeWebhookEventRecord {
    return {
      eventId: row.eventId,
      eventType: row.eventType,
      status: row.status as StripeWebhookProcessingStatus,
      claimToken: row.claimToken,
      attempts: row.attempts,
      lockedUntil: row.lockedUntil,
      lastError: row.lastError,
      payload: row.payload,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
