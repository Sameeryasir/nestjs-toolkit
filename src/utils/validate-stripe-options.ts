import type { StripeModuleOptions } from '../interfaces/stripe-options.interface';

const API_KEY_PATTERN = /^(sk|rk)_(test|live)_/;

export function resolveStripeWebhookSecrets(options: StripeModuleOptions): string[] {
  const secrets = [options.webhookSecret, ...(options.webhookSecrets ?? [])]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map((value) => value.trim());
  return [...new Set(secrets)];
}

export function validateStripeModuleOptions(options: StripeModuleOptions): void {
  if (typeof options.apiKey !== 'string' || !options.apiKey.trim()) {
    throw new Error('Stripe API key is required');
  }

  if (!API_KEY_PATTERN.test(options.apiKey.trim())) {
    throw new Error(
      'Stripe API key looks invalid. Expected a key starting with sk_test_, sk_live_, rk_test_, or rk_live_.',
    );
  }

  const webhookSecrets = resolveStripeWebhookSecrets(options);

  if (options.webhook?.enabled && webhookSecrets.length === 0) {
    throw new Error(
      'webhook.enabled requires webhookSecret (and optional webhookSecrets for rotation).',
    );
  }

  for (const secret of webhookSecrets) {
    if (!secret.startsWith('whsec_')) {
      throw new Error(
        'Stripe webhook secret looks invalid. Expected a secret starting with whsec_.',
      );
    }
  }

  const descriptor = options.defaults?.statementDescriptor?.trim();
  if (descriptor && (descriptor.length < 5 || descriptor.length > 22)) {
    throw new Error('defaults.statementDescriptor must be between 5 and 22 characters');
  }

  const suffix = options.defaults?.statementDescriptorSuffix?.trim();
  if (suffix && suffix.length > 22) {
    throw new Error('defaults.statementDescriptorSuffix must be 22 characters or fewer');
  }
}
