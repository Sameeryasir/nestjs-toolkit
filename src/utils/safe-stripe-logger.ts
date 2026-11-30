import { Logger } from '@nestjs/common';
import type Stripe from 'stripe';

const SENSITIVE_KEY =
  /(secret|password|token|authorization|client_secret|api[_-]?key|webhook|private[_-]?key)/i;

export function redactStripeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[Truncated]';
  if (value == null) return value;
  if (typeof value === 'string') {
    if (
      value.startsWith('sk_') ||
      value.startsWith('rk_') ||
      value.startsWith('whsec_') ||
      value.startsWith('pk_')
    ) {
      return '[Redacted]';
    }
    if (value.includes('_secret_') || value.includes('client_secret') || value.length > 200) {
      return '[Redacted]';
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactStripeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SENSITIVE_KEY.test(key) ? '[Redacted]' : redactStripeValue(nested, depth + 1);
    }
    return out;
  }
  return value;
}

export function createLoggingStripeClient(stripe: Stripe, logger = new Logger('Stripe')): Stripe {
  const wrap = (target: object, path: string[]): object =>
    new Proxy(target, {
      get(obj, prop, receiver) {
        if (typeof prop === 'symbol') {
          return Reflect.get(obj, prop, receiver);
        }
        const value = Reflect.get(obj, prop, receiver);
        if (typeof value === 'function') {
          return (...args: unknown[]) => {
            logger.log(
              `${[...path, prop].join('.')}(${JSON.stringify(redactStripeValue(args))})`,
            );
            return value.apply(obj, args);
          };
        }
        if (value && typeof value === 'object') {
          return wrap(value, [...path, prop]);
        }
        return value;
      },
    });

  return wrap(stripe, ['stripe']) as Stripe;
}
