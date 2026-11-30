export interface StripeApiCallMetric {
  operation: string;
  success: boolean;
  durationMs: number;
}

export interface StripeWebhookMetric {
  eventType: string;
  outcome: 'processed' | 'duplicate' | 'failed' | 'busy' | 'queued' | 'deferred';
  durationMs: number;
}

export interface StripeReconciliationMetric {
  kind: string;
  count: number;
}

export interface StripeObservabilityAdapter {
  recordApiCall?(metric: StripeApiCallMetric): void;
  recordWebhook?(metric: StripeWebhookMetric): void;
  recordReconciliation?(metric: StripeReconciliationMetric): void;
  increment?(name: string, value?: number, labels?: Record<string, string>): void;
  histogram?(name: string, value: number, labels?: Record<string, string>): void;
}
