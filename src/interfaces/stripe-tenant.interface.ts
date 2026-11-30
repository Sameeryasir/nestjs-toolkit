import type Stripe from 'stripe';

export interface StripeTenantCredentials {
  tenantId: string;
  apiKey: string;
  webhookSecret?: string;
  webhookSecrets?: string[];
  stripeAccount?: string;
  config?: Stripe.StripeConfig;
}

export interface StripeTenantCredentialProvider {
  getCredentials(
    tenantId: string,
  ): Promise<StripeTenantCredentials | null> | StripeTenantCredentials | null;
}

export interface StripeTenantManagerOptions {
  provider: StripeTenantCredentialProvider;
  cacheTtlMs?: number;
  maxCachedClients?: number;
}

export interface StripeTenantClientHandle {
  tenantId: string;
  stripe: Stripe;
  credentials: StripeTenantCredentials;
  requestOptions(): Stripe.RequestOptions;
}
