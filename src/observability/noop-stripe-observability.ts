import type { StripeObservabilityAdapter } from '../interfaces/stripe-observability.interface';

export class NoopStripeObservability implements StripeObservabilityAdapter {
  recordApiCall(): void {}
  recordWebhook(): void {}
  recordReconciliation(): void {}
  increment(): void {}
  histogram(): void {}
}
