const SENSITIVE_KEY =
  /(secret|password|token|authorization|client_secret|api[_-]?key|webhook|private[_-]?key)/i;

function isSensitiveString(value: string): boolean {
  return (
    value.startsWith('sk_') ||
    value.startsWith('rk_') ||
    value.startsWith('whsec_') ||
    value.includes('_secret_')
  );
}

export function toSafeStripeResponse(value: unknown, depth = 0): unknown {
  if (depth > 6) return undefined;
  if (value == null) return value;

  if (typeof value === 'string') {
    if (isSensitiveString(value)) return undefined;
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .slice(0, 50)
      .map((item) => toSafeStripeResponse(item, depth + 1))
      .filter((item) => item !== undefined);
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(key)) continue;
      const mapped = toSafeStripeResponse(nested, depth + 1);
      if (mapped !== undefined) {
        out[key] = mapped;
      }
    }
    return out;
  }

  return undefined;
}

export function stripStripeSecrets<T = unknown>(value: T): T {
  return toSafeStripeResponse(value) as T;
}
