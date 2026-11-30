import { Injectable, Logger, Optional } from '@nestjs/common';
import type Stripe from 'stripe';
import { StripeObservabilityService } from '../observability/stripe-observability.service';

export type StripeEventHandler = (event: Stripe.Event) => unknown | Promise<unknown>;

@Injectable()
export class StripeEventDispatcher {
  private readonly logger = new Logger(StripeEventDispatcher.name);
  private readonly handlers = new Map<string, StripeEventHandler[]>();

  constructor(@Optional() private readonly observability?: StripeObservabilityService) {}

  register(eventName: string, handler: StripeEventHandler): void {
    const list = this.handlers.get(eventName) ?? [];
    list.push(handler);
    this.handlers.set(eventName, list);
  }

  async dispatch(event: Stripe.Event): Promise<void> {
    const specific = this.handlers.get(event.type) ?? [];
    const wildcard = this.handlers.get('*') ?? [];
    const matched = [...specific, ...wildcard];

    if (matched.length === 0) {
      this.logger.debug(`No @OnStripeEvent handlers for ${event.type}`);
      return;
    }

    for (const handler of matched) {
      const started = Date.now();
      try {
        await handler(event);
        this.observability?.recordApiCall({
          operation: `webhook.handler.${event.type}`,
          success: true,
          durationMs: Date.now() - started,
        });
      } catch (error) {
        this.observability?.recordApiCall({
          operation: `webhook.handler.${event.type}`,
          success: false,
          durationMs: Date.now() - started,
        });
        const detail = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Handler failed for ${event.type} (${event.id}): ${detail}. Not marking processed so Stripe can retry.`,
        );
        throw error;
      }
    }
  }

  listenerCount(eventName: string): number {
    return (this.handlers.get(eventName) ?? []).length;
  }
}
