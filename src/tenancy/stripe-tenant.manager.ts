import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import Stripe from 'stripe';
import {
  STRIPE_OPTIONS,
  STRIPE_TENANT_CREDENTIAL_PROVIDER,
} from '../stripe.constants';
import type { StripeModuleOptions } from '../interfaces/stripe-options.interface';
import type {
  StripeTenantClientHandle,
  StripeTenantCredentialProvider,
  StripeTenantCredentials,
} from '../interfaces/stripe-tenant.interface';
import { getStripeTenantId } from './stripe-tenant-context';

type CachedClient = {
  handle: StripeTenantClientHandle;
  expiresAt: number;
};

@Injectable()
export class StripeTenantManager {
  private readonly logger = new Logger(StripeTenantManager.name);
  private readonly cache = new Map<string, CachedClient>();
  private readonly cacheTtlMs: number;
  private readonly maxCachedClients: number;

  constructor(
    @Inject(STRIPE_OPTIONS) private readonly options: StripeModuleOptions,
    @Optional()
    @Inject(STRIPE_TENANT_CREDENTIAL_PROVIDER)
    private readonly provider?: StripeTenantCredentialProvider | null,
  ) {
    this.cacheTtlMs = options.multiTenant?.cacheTtlMs ?? 5 * 60_000;
    this.maxCachedClients = options.multiTenant?.maxCachedClients ?? 100;
  }

  async forTenant(tenantId: string): Promise<StripeTenantClientHandle> {
    const id = this.requireTrustedTenantId(tenantId);
    const cached = this.cache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.handle;
    }

    const credentials = await this.resolveCredentials(id);
    const stripe = new Stripe(credentials.apiKey, {
      maxNetworkRetries: 2,
      ...this.options.config,
      ...credentials.config,
    });

    const handle: StripeTenantClientHandle = {
      tenantId: id,
      stripe,
      credentials,
      requestOptions: () =>
        credentials.stripeAccount
          ? { stripeAccount: credentials.stripeAccount }
          : {},
    };

    this.setCache(id, handle);
    return handle;
  }

  async forCurrentTenant(): Promise<StripeTenantClientHandle> {
    const tenantId = getStripeTenantId();
    if (!tenantId) {
      throw new Error(
        'No Stripe tenant in trusted context. Use runWithStripeTenant(...) or pass tenantId explicitly.',
      );
    }
    return this.forTenant(tenantId);
  }

  async resolveWebhookSecrets(tenantId: string): Promise<string[]> {
    const credentials = await this.resolveCredentials(this.requireTrustedTenantId(tenantId));
    return [credentials.webhookSecret, ...(credentials.webhookSecrets ?? [])]
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      .map((value) => value.trim());
  }

  clearCache(tenantId?: string): void {
    if (!tenantId) {
      this.cache.clear();
      return;
    }
    this.cache.delete(tenantId.trim());
  }

  cachedTenantIds(): string[] {
    return [...this.cache.keys()];
  }

  private async resolveCredentials(tenantId: string): Promise<StripeTenantCredentials> {
    if (!this.provider) {
      throw new Error(
        'Multi-tenant mode requires multiTenant.provider (StripeTenantCredentialProvider).',
      );
    }

    const credentials = await this.provider.getCredentials(tenantId);
    if (!credentials) {
      throw new Error(`No Stripe credentials found for tenant "${tenantId}"`);
    }
    if (credentials.tenantId !== tenantId) {
      throw new Error('Credential provider returned mismatched tenantId');
    }
    if (typeof credentials.apiKey !== 'string' || !credentials.apiKey.trim()) {
      throw new Error(`Stripe API key missing for tenant "${tenantId}"`);
    }
    if (!/^(sk|rk)_(test|live)_/.test(credentials.apiKey.trim())) {
      throw new Error(`Stripe API key looks invalid for tenant "${tenantId}"`);
    }

    return {
      ...credentials,
      apiKey: credentials.apiKey.trim(),
      stripeAccount: credentials.stripeAccount?.trim() || undefined,
    };
  }

  private requireTrustedTenantId(tenantId: string): string {
    if (typeof tenantId !== 'string' || !tenantId.trim()) {
      throw new Error(
        'tenantId is required and must be resolved from trusted application context (never from unverified frontend input alone).',
      );
    }
    return tenantId.trim();
  }

  private setCache(tenantId: string, handle: StripeTenantClientHandle): void {
    if (this.cache.size >= this.maxCachedClients) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
      this.logger.debug(`Stripe tenant client cache evicted ${oldest}`);
    }
    this.cache.set(tenantId, {
      handle,
      expiresAt: Date.now() + this.cacheTtlMs,
    });
  }
}
