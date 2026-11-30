import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type Stripe from 'stripe';
import type { StripeModuleOptions } from '../interfaces/stripe-options.interface';
import { STRIPE_OPTIONS } from '../stripe.constants';
import { StripeWebhookProcessor } from '../services/stripe-webhook-processor.service';
import type { StripeWebhookQueueJob, StripeWebhookQueuePort } from './stripe-webhook-queue.port';

type BullQueueLike = {
  add(
    name: string,
    data: unknown,
    opts?: { jobId?: string; attempts?: number; backoff?: unknown; removeOnComplete?: boolean },
  ): Promise<unknown>;
  close(): Promise<void>;
};

type BullWorkerLike = {
  close(): Promise<void>;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
};

@Injectable()
export class StripeWebhookBullMqQueue implements StripeWebhookQueuePort, OnModuleDestroy {
  private readonly logger = new Logger(StripeWebhookBullMqQueue.name);
  private queue: BullQueueLike | null = null;
  private worker: BullWorkerLike | null = null;
  private readonly queueName: string;
  private readonly maxAttempts: number;
  private initPromise: Promise<void> | null = null;

  constructor(
    @Inject(STRIPE_OPTIONS) private readonly options: StripeModuleOptions,
    private readonly moduleRef: ModuleRef,
  ) {
    this.queueName = options.webhookQueue?.name ?? 'nestjs-stripe-webhooks';
    this.maxAttempts = options.webhookQueue?.maxAttempts ?? 8;
  }

  async enqueue(job: StripeWebhookQueueJob): Promise<void> {
    await this.ensureStarted();
    if (!this.queue) {
      throw new Error(
        'webhookQueue.enabled requires the optional "bullmq" package. Install bullmq to use queue processing.',
      );
    }
    await this.queue.add(
      'stripe-event',
      {
        event: job.event,
        claimToken: job.claimToken,
      },
      {
        jobId: job.event.id,
        attempts: this.maxAttempts,
        backoff: {
          type: 'exponential',
          delay: this.options.webhookQueue?.backoffMs ?? 1000,
        },
        removeOnComplete: true,
      },
    );
  }

  async close(): Promise<void> {
    await this.worker?.close().catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
    this.worker = null;
    this.queue = null;
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }

  private async ensureStarted(): Promise<void> {
    if (this.queue) return;
    if (!this.initPromise) {
      this.initPromise = this.start();
    }
    await this.initPromise;
  }

  private async start(): Promise<void> {
    type BullMqModule = {
      Queue: new (name: string, opts: { connection: unknown }) => BullQueueLike;
      Worker: new (
        name: string,
        processor: (job: { data: { event: Stripe.Event; claimToken: string } }) => Promise<unknown>,
        opts: { connection: unknown; concurrency?: number },
      ) => BullWorkerLike;
    };

    let bullmq: BullMqModule;
    try {
      const load = new Function('specifier', 'return import(specifier)') as (
        specifier: string,
      ) => Promise<BullMqModule>;
      bullmq = await load('bullmq');
    } catch {
      throw new Error(
        'webhookQueue.enabled requires the optional "bullmq" package. Install bullmq to use queue processing.',
      );
    }

    const connection = this.options.webhookQueue?.connection;
    if (!connection) {
      throw new Error('webhookQueue.connection is required when webhookQueue.enabled is true');
    }

    this.queue = new bullmq.Queue(this.queueName, { connection });
    this.worker = new bullmq.Worker(
      this.queueName,
      async (job) => {
        const processor = this.moduleRef.get(StripeWebhookProcessor, { strict: false });
        await processor.runClaimedHandlers(job.data.event, job.data.claimToken);
      },
      {
        connection,
        concurrency: this.options.webhookQueue?.concurrency ?? 5,
      },
    );

    this.worker.on('failed', (...args: unknown[]) => {
      const job = args[0] as { id?: string } | undefined;
      const error = args[1] as Error | undefined;
      this.logger.error(
        `Webhook queue job failed (${job?.id ?? 'unknown'}): ${error?.message ?? 'unknown error'}`,
      );
    });
  }
}
