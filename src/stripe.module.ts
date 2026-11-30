import { Module, DynamicModule, Provider } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, DiscoveryModule } from '@nestjs/core';
import type {
  StripeModuleOptions,
  StripeModuleAsyncOptions,
  StripeWebhookDedupeProvider,
  StripeWebhookEventStoreProvider,
  StripeWebhookQueueOptions,
  StripeHealthCheckOptions,
  StripeModuleMultiTenantOptions,
  StripeModuleReconciliationOptions,
  StripeObservabilityProvider,
} from './interfaces/stripe-options.interface';
import {
  STRIPE_CLIENT,
  STRIPE_OPTIONS,
  STRIPE_WEBHOOK_DEDUPE,
  STRIPE_WEBHOOK_EVENT_STORE,
  STRIPE_WEBHOOK_QUEUE,
  STRIPE_TENANT_CREDENTIAL_PROVIDER,
  STRIPE_RECONCILIATION_ADAPTER,
  STRIPE_OBSERVABILITY,
} from './stripe.constants';
import { stripeProvider } from './stripe.provider';
import { StripePaymentService } from './services/stripe-payment.service';
import { StripeCustomerService } from './services/stripe-customer.service';
import { StripeSubscriptionService } from './services/stripe-subscription.service';
import { StripeCheckoutService } from './services/stripe-checkout.service';
import { StripeWebhookService } from './services/stripe-webhook.service';
import { StripePaymentMethodService } from './services/stripe-payment-method.service';
import { StripeBillingPortalService } from './services/stripe-billing-portal.service';
import { StripeInvoiceService } from './services/stripe-invoice.service';
import { StripeConnectService } from './services/stripe-connect.service';
import { StripeSetupIntentService } from './services/stripe-setup-intent.service';
import { StripeHealthService } from './services/stripe-health.service';
import { StripeWebhookProcessor } from './services/stripe-webhook-processor.service';
import { StripeWebhookReplayService } from './services/stripe-webhook-replay.service';
import { StripeProductService } from './services/stripe-product.service';
import { StripePriceService } from './services/stripe-price.service';
import { StripeCouponService } from './services/stripe-coupon.service';
import { StripePromotionCodeService } from './services/stripe-promotion-code.service';
import { StripeDisputeService } from './services/stripe-dispute.service';
import { StripeBalanceService } from './services/stripe-balance.service';
import { StripeTaxService } from './services/stripe-tax.service';
import { StripeBillingMeterService } from './services/stripe-billing-meter.service';
import { StripePaymentLinkService } from './services/stripe-payment-link.service';
import { StripeReconciliationService } from './services/stripe-reconciliation.service';
import { StripeCheckoutRecipeService } from './recipes/checkout-recipe';
import { StripeDefaultsService } from './utils/stripe-defaults';
import { StripeEventDispatcher } from './events/stripe-event.dispatcher';
import { StripeEventExplorer } from './events/stripe-event.explorer';
import {
  StripeWebhookController,
  applyStripeWebhookPath,
} from './controllers/stripe-webhook.controller';
import {
  StripeHealthController,
  applyStripeHealthPath,
} from './controllers/stripe-health.controller';
import { StripeExceptionFilter } from './filters/stripe-exception.filter';
import { StripeLoggingInterceptor } from './interceptors/stripe-logging.interceptor';
import { StripeIdempotentInterceptor } from './interceptors/stripe-idempotent.interceptor';
import { StripeRawBodyGuard } from './guards/stripe-raw-body.guard';
import { LegacyDedupeEventStoreAdapter } from './dedupe/legacy-dedupe-event-store.adapter';
import { StripeWebhookBullMqQueue } from './queue/stripe-webhook-bullmq.queue';
import { StripeTenantManager } from './tenancy/stripe-tenant.manager';
import { StripeObservabilityService } from './observability/stripe-observability.service';
import type { StripeWebhookDedupeStore } from './interfaces/stripe-webhook-dedupe.interface';
import type { StripeWebhookEventStore } from './interfaces/stripe-webhook-event-store.interface';

const services = [
  StripePaymentService,
  StripeCustomerService,
  StripeSubscriptionService,
  StripeCheckoutService,
  StripeWebhookService,
  StripePaymentMethodService,
  StripeBillingPortalService,
  StripeInvoiceService,
  StripeConnectService,
  StripeSetupIntentService,
  StripeHealthService,
  StripeProductService,
  StripePriceService,
  StripeCouponService,
  StripePromotionCodeService,
  StripeDisputeService,
  StripeBalanceService,
  StripeTaxService,
  StripeBillingMeterService,
  StripePaymentLinkService,
  StripeReconciliationService,
  StripeCheckoutRecipeService,
  StripeDefaultsService,
  StripeEventDispatcher,
  StripeEventExplorer,
  StripeWebhookProcessor,
  StripeWebhookReplayService,
  StripeTenantManager,
  StripeObservabilityService,
];

@Module({})
export class StripeModule {
  static forRoot(options: StripeModuleOptions): DynamicModule {
    return this.register(
      { provide: STRIPE_OPTIONS, useValue: options },
      {
        global: options.global,
        webhook: options.webhook,
        exceptionFilter: options.exceptionFilter,
        webhookDedupe: options.webhookDedupe,
        webhookEventStore: options.webhookEventStore,
        webhookQueue: options.webhookQueue,
        multiTenant: options.multiTenant,
        reconciliation: options.reconciliation,
        observability: options.observability,
        healthCheck: options.healthCheck,
        logging: options.logging,
      },
    );
  }

  static forRootAsync(options: StripeModuleAsyncOptions): DynamicModule {
    return {
      ...this.register(
        {
          provide: STRIPE_OPTIONS,
          useFactory: async (...args: unknown[]) => {
            const resolved = await options.useFactory(...(args as never[]));
            return {
              ...resolved,
              webhook: options.webhook ?? resolved.webhook,
              exceptionFilter: options.exceptionFilter ?? resolved.exceptionFilter,
              webhookDedupe: options.webhookDedupe ?? resolved.webhookDedupe,
              webhookEventStore: options.webhookEventStore ?? resolved.webhookEventStore,
              webhookQueue: options.webhookQueue ?? resolved.webhookQueue,
              multiTenant: options.multiTenant ?? resolved.multiTenant,
              reconciliation: options.reconciliation ?? resolved.reconciliation,
              observability: options.observability ?? resolved.observability,
              healthCheck: options.healthCheck ?? resolved.healthCheck,
              logging: options.logging ?? resolved.logging,
              defaults: options.defaults ?? resolved.defaults,
            } satisfies StripeModuleOptions;
          },
          inject: options.inject ?? [],
        },
        {
          global: options.global,
          webhook: options.webhook,
          exceptionFilter: options.exceptionFilter,
          webhookDedupe: options.webhookDedupe,
          webhookEventStore: options.webhookEventStore,
          webhookQueue: options.webhookQueue,
          multiTenant: options.multiTenant,
          reconciliation: options.reconciliation,
          observability: options.observability,
          healthCheck: options.healthCheck,
          logging: options.logging,
        },
      ),
      imports: [...(options.imports ?? []), DiscoveryModule],
    };
  }

  private static register(
    optionsProvider: Provider,
    flags: {
      global?: boolean;
      webhook?: StripeModuleOptions['webhook'];
      exceptionFilter?: boolean;
      webhookDedupe?: StripeWebhookDedupeProvider;
      webhookEventStore?: StripeWebhookEventStoreProvider;
      webhookQueue?: StripeWebhookQueueOptions;
      multiTenant?: StripeModuleMultiTenantOptions;
      reconciliation?: StripeModuleReconciliationOptions;
      observability?: StripeObservabilityProvider;
      healthCheck?: StripeHealthCheckOptions;
      logging?: boolean;
    } = {},
  ): DynamicModule {
    const providers: Provider[] = [
      optionsProvider,
      stripeProvider,
      ...services,
      this.createDedupeProvider(flags.webhookDedupe),
      this.createEventStoreProvider(flags.webhookEventStore, flags.webhookDedupe),
      this.createQueueProvider(flags.webhookQueue),
      this.createTenantProvider(flags.multiTenant),
      this.createReconciliationProvider(flags.reconciliation),
      this.createObservabilityProvider(flags.observability),
      StripeRawBodyGuard,
      StripeIdempotentInterceptor,
      { provide: APP_INTERCEPTOR, useExisting: StripeIdempotentInterceptor },
    ];
    const controllers: Array<typeof StripeWebhookController | typeof StripeHealthController> = [];

    if (flags.webhook?.enabled) {
      applyStripeWebhookPath(flags.webhook.path);
      controllers.push(StripeWebhookController);
    }

    if (flags.healthCheck?.enabled) {
      applyStripeHealthPath(flags.healthCheck.path);
      controllers.push(StripeHealthController);
    }

    if (flags.exceptionFilter) {
      providers.push({ provide: APP_FILTER, useClass: StripeExceptionFilter });
    }

    providers.push(StripeLoggingInterceptor);
    if (flags.logging) {
      providers.push({ provide: APP_INTERCEPTOR, useExisting: StripeLoggingInterceptor });
    }

    return {
      module: StripeModule,
      global: flags.global ?? false,
      imports: [DiscoveryModule],
      controllers,
      providers,
      exports: [
        STRIPE_CLIENT,
        STRIPE_WEBHOOK_DEDUPE,
        STRIPE_WEBHOOK_EVENT_STORE,
        STRIPE_WEBHOOK_QUEUE,
        STRIPE_TENANT_CREDENTIAL_PROVIDER,
        STRIPE_RECONCILIATION_ADAPTER,
        STRIPE_OBSERVABILITY,
        ...services,
        StripeEventDispatcher,
        StripeLoggingInterceptor,
        StripeIdempotentInterceptor,
        StripeRawBodyGuard,
      ],
    };
  }

  private static createDedupeProvider(dedupe?: StripeWebhookDedupeProvider): Provider {
    if (!dedupe) {
      return { provide: STRIPE_WEBHOOK_DEDUPE, useValue: null };
    }
    if ('useValue' in dedupe) {
      return { provide: STRIPE_WEBHOOK_DEDUPE, useValue: dedupe.useValue };
    }
    if ('useClass' in dedupe) {
      return { provide: STRIPE_WEBHOOK_DEDUPE, useClass: dedupe.useClass };
    }
    return { provide: STRIPE_WEBHOOK_DEDUPE, useExisting: dedupe.useExisting };
  }

  private static createEventStoreProvider(
    eventStore?: StripeWebhookEventStoreProvider,
    dedupe?: StripeWebhookDedupeProvider,
  ): Provider {
    if (eventStore) {
      if ('useValue' in eventStore) {
        return { provide: STRIPE_WEBHOOK_EVENT_STORE, useValue: eventStore.useValue };
      }
      if ('useClass' in eventStore) {
        return { provide: STRIPE_WEBHOOK_EVENT_STORE, useClass: eventStore.useClass };
      }
      return { provide: STRIPE_WEBHOOK_EVENT_STORE, useExisting: eventStore.useExisting };
    }

    if (dedupe) {
      return {
        provide: STRIPE_WEBHOOK_EVENT_STORE,
        useFactory: (legacy: StripeWebhookDedupeStore | null): StripeWebhookEventStore | null => {
          if (!legacy) return null;
          return new LegacyDedupeEventStoreAdapter(legacy);
        },
        inject: [STRIPE_WEBHOOK_DEDUPE],
      };
    }

    return { provide: STRIPE_WEBHOOK_EVENT_STORE, useValue: null };
  }

  private static createQueueProvider(queue?: StripeWebhookQueueOptions): Provider {
    if (!queue?.enabled) {
      return { provide: STRIPE_WEBHOOK_QUEUE, useValue: null };
    }
    if (queue.provider) {
      if ('useValue' in queue.provider) {
        return { provide: STRIPE_WEBHOOK_QUEUE, useValue: queue.provider.useValue };
      }
      if ('useClass' in queue.provider) {
        return { provide: STRIPE_WEBHOOK_QUEUE, useClass: queue.provider.useClass };
      }
      return { provide: STRIPE_WEBHOOK_QUEUE, useExisting: queue.provider.useExisting };
    }
    return { provide: STRIPE_WEBHOOK_QUEUE, useClass: StripeWebhookBullMqQueue };
  }

  private static createTenantProvider(multiTenant?: StripeModuleMultiTenantOptions): Provider {
    if (!multiTenant?.provider) {
      return { provide: STRIPE_TENANT_CREDENTIAL_PROVIDER, useValue: null };
    }
    const provider = multiTenant.provider;
    if ('useValue' in provider) {
      return { provide: STRIPE_TENANT_CREDENTIAL_PROVIDER, useValue: provider.useValue };
    }
    if ('useClass' in provider) {
      return { provide: STRIPE_TENANT_CREDENTIAL_PROVIDER, useClass: provider.useClass };
    }
    return { provide: STRIPE_TENANT_CREDENTIAL_PROVIDER, useExisting: provider.useExisting };
  }

  private static createReconciliationProvider(
    reconciliation?: StripeModuleReconciliationOptions,
  ): Provider {
    if (!reconciliation?.adapter) {
      return { provide: STRIPE_RECONCILIATION_ADAPTER, useValue: null };
    }
    const adapter = reconciliation.adapter;
    if ('useValue' in adapter) {
      return { provide: STRIPE_RECONCILIATION_ADAPTER, useValue: adapter.useValue };
    }
    if ('useClass' in adapter) {
      return { provide: STRIPE_RECONCILIATION_ADAPTER, useClass: adapter.useClass };
    }
    return { provide: STRIPE_RECONCILIATION_ADAPTER, useExisting: adapter.useExisting };
  }

  private static createObservabilityProvider(
    observability?: StripeObservabilityProvider,
  ): Provider {
    if (!observability) {
      return { provide: STRIPE_OBSERVABILITY, useValue: null };
    }
    if ('useValue' in observability) {
      return { provide: STRIPE_OBSERVABILITY, useValue: observability.useValue };
    }
    if ('useClass' in observability) {
      return { provide: STRIPE_OBSERVABILITY, useClass: observability.useClass };
    }
    return { provide: STRIPE_OBSERVABILITY, useExisting: observability.useExisting };
  }
}
