import { AsyncLocalStorage } from 'node:async_hooks';

export type StripeIdempotencyStore = { key?: string };

export const stripeIdempotencyAls = new AsyncLocalStorage<StripeIdempotencyStore>();

export function buildStripeIdempotencyKey(
  template: string,
  values: Record<string, unknown>,
): string {
  if (!template?.trim()) {
    throw new Error('Idempotency template is required');
  }

  return template.replace(/:([A-Za-z0-9_]+)/g, (_match, key: string) => {
    const value = values[key];
    if (value == null || value === '') {
      throw new Error(`Missing idempotency value for :${key} in template "${template}"`);
    }
    return String(value);
  });
}

export function getStripeIdempotencyKeyFromContext(): string | undefined {
  return stripeIdempotencyAls.getStore()?.key;
}

export function withStripeIdempotencyKey<T>(
  key: string,
  run: () => T,
): T {
  return stripeIdempotencyAls.run({ key }, run);
}

export function mergeStripeIdempotency(
  options?: { idempotencyKey?: string } & Record<string, unknown>,
): { idempotencyKey?: string } & Record<string, unknown> {
  const fromContext = getStripeIdempotencyKeyFromContext();
  if (!fromContext) return { ...options };
  return {
    ...options,
    idempotencyKey: options?.idempotencyKey ?? fromContext,
  };
}
