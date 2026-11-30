import type {
  StripeApiCallMetric,
  StripeObservabilityAdapter,
  StripeReconciliationMetric,
  StripeWebhookMetric,
} from '../interfaces/stripe-observability.interface';

type OtelApi = {
  metrics: {
    getMeter(name: string): {
      createCounter(name: string): {
        add(value: number, attributes?: Record<string, string>): void;
      };
      createHistogram(name: string): {
        record(value: number, attributes?: Record<string, string>): void;
      };
    };
  };
};

export class OpenTelemetryStripeObservability implements StripeObservabilityAdapter {
  private readonly meterName: string;
  private api: OtelApi | null = null;
  private initPromise: Promise<void> | null = null;

  constructor(meterName = 'nestjs-stripe') {
    this.meterName = meterName;
  }

  recordApiCall(metric: StripeApiCallMetric): void {
    void this.withMeter((meter) => {
      meter
        .createCounter('stripe_api_calls_total')
        .add(1, {
          operation: metric.operation,
          success: String(metric.success),
        });
      meter.createHistogram('stripe_api_duration_ms').record(metric.durationMs, {
        operation: metric.operation,
      });
    });
  }

  recordWebhook(metric: StripeWebhookMetric): void {
    void this.withMeter((meter) => {
      meter.createCounter('stripe_webhook_events_total').add(1, {
        event_type: metric.eventType,
        outcome: metric.outcome,
      });
      meter.createHistogram('stripe_webhook_duration_ms').record(metric.durationMs, {
        event_type: metric.eventType,
        outcome: metric.outcome,
      });
    });
  }

  recordReconciliation(metric: StripeReconciliationMetric): void {
    void this.withMeter((meter) => {
      meter.createCounter('stripe_reconciliation_discrepancies_total').add(metric.count, {
        kind: metric.kind,
      });
    });
  }

  increment(name: string, value = 1, labels: Record<string, string> = {}): void {
    void this.withMeter((meter) => {
      meter.createCounter(name).add(value, labels);
    });
  }

  histogram(name: string, value: number, labels: Record<string, string> = {}): void {
    void this.withMeter((meter) => {
      meter.createHistogram(name).record(value, labels);
    });
  }

  private async withMeter(
    fn: (meter: ReturnType<OtelApi['metrics']['getMeter']>) => void,
  ): Promise<void> {
    await this.ensureApi();
    if (!this.api) return;
    fn(this.api.metrics.getMeter(this.meterName));
  }

  private async ensureApi(): Promise<void> {
    if (this.api) return;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        try {
          const load = new Function('specifier', 'return import(specifier)') as (
            specifier: string,
          ) => Promise<OtelApi>;
          this.api = await load('@opentelemetry/api');
        } catch {
          this.api = null;
        }
      })();
    }
    await this.initPromise;
  }
}
