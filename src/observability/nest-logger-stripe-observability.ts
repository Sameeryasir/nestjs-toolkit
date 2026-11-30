import { Injectable, Logger } from '@nestjs/common';
import type {
  StripeApiCallMetric,
  StripeObservabilityAdapter,
  StripeReconciliationMetric,
  StripeWebhookMetric,
} from '../interfaces/stripe-observability.interface';

@Injectable()
export class NestLoggerStripeObservability implements StripeObservabilityAdapter {
  private readonly logger = new Logger('StripeObservability');

  recordApiCall(metric: StripeApiCallMetric): void {
    this.logger.debug(
      `api ${metric.operation} ${metric.success ? 'ok' : 'error'} ${metric.durationMs}ms`,
    );
  }

  recordWebhook(metric: StripeWebhookMetric): void {
    this.logger.log(
      `webhook ${metric.eventType} ${metric.outcome} ${metric.durationMs}ms`,
    );
  }

  recordReconciliation(metric: StripeReconciliationMetric): void {
    this.logger.warn(`reconciliation ${metric.kind} count=${metric.count}`);
  }

  increment(name: string, value = 1, labels: Record<string, string> = {}): void {
    this.logger.debug(`increment ${name}=${value} ${this.safeLabels(labels)}`);
  }

  histogram(name: string, value: number, labels: Record<string, string> = {}): void {
    this.logger.debug(`histogram ${name}=${value} ${this.safeLabels(labels)}`);
  }

  private safeLabels(labels: Record<string, string>): string {
    const banned = new Set([
      'customerId',
      'paymentIntentId',
      'payment_id',
      'customer_id',
      'apiKey',
      'secret',
    ]);
    const safe = Object.entries(labels).filter(([key]) => !banned.has(key));
    if (!safe.length) return '';
    return safe.map(([key, value]) => `${key}=${value}`).join(' ');
  }
}
