import { Inject, Injectable, Optional } from '@nestjs/common';
import { STRIPE_OBSERVABILITY } from '../stripe.constants';
import type {
  StripeApiCallMetric,
  StripeObservabilityAdapter,
  StripeReconciliationMetric,
  StripeWebhookMetric,
} from '../interfaces/stripe-observability.interface';
import { NoopStripeObservability } from './noop-stripe-observability';

@Injectable()
export class StripeObservabilityService implements StripeObservabilityAdapter {
  private readonly adapter: StripeObservabilityAdapter;

  constructor(
    @Optional()
    @Inject(STRIPE_OBSERVABILITY)
    adapter?: StripeObservabilityAdapter | null,
  ) {
    this.adapter = adapter ?? new NoopStripeObservability();
  }

  recordApiCall(metric: StripeApiCallMetric): void {
    this.adapter.recordApiCall?.(metric);
  }

  recordWebhook(metric: StripeWebhookMetric): void {
    this.adapter.recordWebhook?.(metric);
  }

  recordReconciliation(metric: StripeReconciliationMetric): void {
    this.adapter.recordReconciliation?.(metric);
  }

  increment(name: string, value = 1, labels?: Record<string, string>): void {
    this.adapter.increment?.(name, value, labels);
  }

  histogram(name: string, value: number, labels?: Record<string, string>): void {
    this.adapter.histogram?.(name, value, labels);
  }
}
