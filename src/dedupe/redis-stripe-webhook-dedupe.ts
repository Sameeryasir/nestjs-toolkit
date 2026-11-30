import { Injectable } from '@nestjs/common';
import type { StripeWebhookDedupeStore } from '../interfaces/stripe-webhook-dedupe.interface';

export interface StripeRedisDedupeClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode?: string, ttl?: number): Promise<unknown>;
}

export interface RedisStripeWebhookDedupeOptions {
  keyPrefix?: string;
  ttlSeconds?: number;
}

@Injectable()
export class RedisStripeWebhookDedupe implements StripeWebhookDedupeStore {
  private readonly prefix: string;
  private readonly ttlSeconds: number;

  constructor(
    private readonly redis: StripeRedisDedupeClient,
    options: RedisStripeWebhookDedupeOptions = {},
  ) {
    this.prefix = options.keyPrefix ?? 'nestjs-stripe:evt:';
    this.ttlSeconds = options.ttlSeconds ?? 60 * 60 * 24 * 7;
  }

  async isProcessed(eventId: string): Promise<boolean> {
    const value = await this.redis.get(this.prefix + eventId);
    return value != null;
  }

  async markProcessed(eventId: string): Promise<void> {
    await this.redis.set(this.prefix + eventId, '1', 'EX', this.ttlSeconds);
  }
}
