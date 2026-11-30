import type { ModuleMetadata, FactoryProvider, Type } from '@nestjs/common';
import type Stripe from 'stripe';
import type { StripeWebhookDedupeStore } from './stripe-webhook-dedupe.interface';
import type { StripeWebhookEventStore } from './stripe-webhook-event-store.interface';
import type { StripeWebhookQueuePort } from '../queue/stripe-webhook-queue.port';
import type {
  StripeTenantCredentialProvider,
  StripeTenantManagerOptions,
} from './stripe-tenant.interface';
import type {
  StripeReconciliationAdapter,
  StripeReconciliationOptions,
} from './stripe-reconciliation.interface';
import type { StripeObservabilityAdapter } from './stripe-observability.interface';

export type StripeWebhookAckMode = 'after-handlers' | 'after-claim';

export interface StripeWebhookRouteOptions {
  enabled: boolean;
  path?: string;
  ackMode?: StripeWebhookAckMode;
}

export interface StripeHealthCheckOptions {
  enabled: boolean;
  path?: string;
}

export interface StripeModuleDefaults {
  currency?: string;
  statementDescriptor?: string;
  statementDescriptorSuffix?: string;
}

export type StripeWebhookDedupeProvider =
  | { useClass: Type<StripeWebhookDedupeStore> }
  | { useExisting: Type<StripeWebhookDedupeStore> }
  | { useValue: StripeWebhookDedupeStore };

export type StripeWebhookEventStoreProvider =
  | { useClass: Type<StripeWebhookEventStore> }
  | { useExisting: Type<StripeWebhookEventStore> }
  | { useValue: StripeWebhookEventStore };

export type StripeWebhookQueueProvider =
  | { useClass: Type<StripeWebhookQueuePort> }
  | { useExisting: Type<StripeWebhookQueuePort> }
  | { useValue: StripeWebhookQueuePort };

export type StripeTenantCredentialProviderRef =
  | { useClass: Type<StripeTenantCredentialProvider> }
  | { useExisting: Type<StripeTenantCredentialProvider> }
  | { useValue: StripeTenantCredentialProvider };

export type StripeReconciliationAdapterProvider =
  | { useClass: Type<StripeReconciliationAdapter> }
  | { useExisting: Type<StripeReconciliationAdapter> }
  | { useValue: StripeReconciliationAdapter };

export type StripeObservabilityProvider =
  | { useClass: Type<StripeObservabilityAdapter> }
  | { useExisting: Type<StripeObservabilityAdapter> }
  | { useValue: StripeObservabilityAdapter };

export interface StripeWebhookQueueOptions {
  enabled: boolean;
  name?: string;
  concurrency?: number;
  maxAttempts?: number;
  backoffMs?: number;
  connection?: Record<string, unknown>;
  provider?: StripeWebhookQueueProvider;
}

export interface StripeModuleMultiTenantOptions
  extends Omit<StripeTenantManagerOptions, 'provider'> {
  provider: StripeTenantCredentialProviderRef;
}

export interface StripeModuleReconciliationOptions
  extends Omit<StripeReconciliationOptions, 'adapter'> {
  adapter: StripeReconciliationAdapterProvider;
}

export interface StripeModuleOptions {
  apiKey: string;
  webhookSecret?: string;
  webhookSecrets?: string[];
  config?: Stripe.StripeConfig;
  global?: boolean;
  webhook?: StripeWebhookRouteOptions;
  exceptionFilter?: boolean;
  webhookDedupe?: StripeWebhookDedupeProvider;
  webhookEventStore?: StripeWebhookEventStoreProvider;
  webhookQueue?: StripeWebhookQueueOptions;
  multiTenant?: StripeModuleMultiTenantOptions;
  reconciliation?: StripeModuleReconciliationOptions;
  observability?: StripeObservabilityProvider;
  healthCheck?: StripeHealthCheckOptions;
  logging?: boolean;
  defaults?: StripeModuleDefaults;
}

export interface StripeModuleAsyncOptions extends Pick<ModuleMetadata, 'imports'> {
  inject?: FactoryProvider['inject'];
  useFactory: (...args: any[]) => StripeModuleOptions | Promise<StripeModuleOptions>;
  global?: boolean;
  webhook?: StripeWebhookRouteOptions;
  exceptionFilter?: boolean;
  webhookDedupe?: StripeWebhookDedupeProvider;
  webhookEventStore?: StripeWebhookEventStoreProvider;
  webhookQueue?: StripeWebhookQueueOptions;
  multiTenant?: StripeModuleMultiTenantOptions;
  reconciliation?: StripeModuleReconciliationOptions;
  observability?: StripeObservabilityProvider;
  healthCheck?: StripeHealthCheckOptions;
  logging?: boolean;
  defaults?: StripeModuleDefaults;
}
