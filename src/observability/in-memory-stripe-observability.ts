import type {
  StripeApiCallMetric,
  StripeObservabilityAdapter,
  StripeReconciliationMetric,
  StripeWebhookMetric,
} from '../interfaces/stripe-observability.interface';

export class InMemoryStripeObservability implements StripeObservabilityAdapter {
  readonly counters = new Map<string, number>();
  readonly histograms = new Map<string, number[]>();
  readonly apiCalls: StripeApiCallMetric[] = [];
  readonly webhooks: StripeWebhookMetric[] = [];
  readonly reconciliations: StripeReconciliationMetric[] = [];

  recordApiCall(metric: StripeApiCallMetric): void {
    this.apiCalls.push(metric);
    this.increment(`stripe_api_${metric.success ? 'success' : 'error'}_total`);
    this.histogram('stripe_api_duration_ms', metric.durationMs, {
      operation: metric.operation,
    });
  }

  recordWebhook(metric: StripeWebhookMetric): void {
    this.webhooks.push(metric);
    this.increment(`stripe_webhook_${metric.outcome}_total`, 1, {
      eventType: metric.eventType,
    });
    this.histogram('stripe_webhook_duration_ms', metric.durationMs, {
      eventType: metric.eventType,
    });
  }

  recordReconciliation(metric: StripeReconciliationMetric): void {
    this.reconciliations.push(metric);
    this.increment('stripe_reconciliation_discrepancy_total', metric.count, {
      kind: metric.kind,
    });
  }

  increment(name: string, value = 1, _labels?: Record<string, string>): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + value);
  }

  histogram(name: string, value: number, _labels?: Record<string, string>): void {
    const rows = this.histograms.get(name) ?? [];
    rows.push(value);
    this.histograms.set(name, rows);
  }

  snapshot(): {
    counters: Record<string, number>;
    histograms: Record<string, number[]>;
  } {
    return {
      counters: Object.fromEntries(this.counters),
      histograms: Object.fromEntries(this.histograms),
    };
  }

  clear(): void {
    this.counters.clear();
    this.histograms.clear();
    this.apiCalls.length = 0;
    this.webhooks.length = 0;
    this.reconciliations.length = 0;
  }
}
