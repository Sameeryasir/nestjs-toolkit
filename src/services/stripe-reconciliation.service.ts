import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import {
  STRIPE_OPTIONS,
  STRIPE_RECONCILIATION_ADAPTER,
} from '../stripe.constants';
import type { StripeModuleOptions } from '../interfaces/stripe-options.interface';
import type {
  StripeLocalPaymentRecord,
  StripeReconciliationAdapter,
  StripeReconciliationDiscrepancy,
  StripeReconciliationReport,
} from '../interfaces/stripe-reconciliation.interface';
import { StripeObservabilityService } from '../observability/stripe-observability.service';

export interface StripeReconciliationRunOptions {
  dryRun?: boolean;
  limit?: number;
  cursor?: string;
}

@Injectable()
export class StripeReconciliationService {
  private readonly logger = new Logger(StripeReconciliationService.name);

  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    @Inject(STRIPE_OPTIONS) private readonly options: StripeModuleOptions,
    @Optional()
    @Inject(STRIPE_RECONCILIATION_ADAPTER)
    private readonly adapter?: StripeReconciliationAdapter | null,
    @Optional() private readonly observability?: StripeObservabilityService,
  ) {}

  async checkPayment(
    paymentIntentId: string,
    options: StripeReconciliationRunOptions = {},
  ): Promise<StripeReconciliationReport> {
    const adapter = this.requireAdapter();
    const dryRun = options.dryRun ?? this.defaultDryRun();
    const pi = await this.stripe.paymentIntents.retrieve(paymentIntentId);
    const local = await adapter.findLocalPayment(paymentIntentId);
    const discrepancies = this.diffPayment(pi, local);
    const corrected = await this.maybeCorrect(discrepancies, dryRun);
    this.emit(discrepancies);
    return {
      dryRun,
      checked: 1,
      discrepancies,
      corrected,
    };
  }

  async checkSubscription(
    subscriptionId: string,
    options: StripeReconciliationRunOptions = {},
  ): Promise<StripeReconciliationReport> {
    const adapter = this.requireAdapter();
    const dryRun = options.dryRun ?? this.defaultDryRun();
    if (!adapter.findLocalSubscription) {
      throw new Error('Reconciliation adapter does not implement findLocalSubscription');
    }

    const sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    const local = await adapter.findLocalSubscription(subscriptionId);
    const discrepancies: StripeReconciliationDiscrepancy[] = [];

    if (!local) {
      discrepancies.push({
        kind: 'subscription_status_mismatch',
        resourceType: 'subscription',
        resourceId: subscriptionId,
        stripeStatus: sub.status,
        localStatus: undefined,
        details: { reason: 'missing_local_subscription' },
      });
    } else if (local.status !== sub.status) {
      discrepancies.push({
        kind: 'subscription_status_mismatch',
        resourceType: 'subscription',
        resourceId: subscriptionId,
        stripeStatus: sub.status,
        localStatus: local.status,
      });
    }

    const corrected = await this.maybeCorrect(discrepancies, dryRun);
    this.emit(discrepancies);
    return { dryRun, checked: 1, discrepancies, corrected };
  }

  async reconcilePendingPayments(
    options: StripeReconciliationRunOptions = {},
  ): Promise<StripeReconciliationReport> {
    const adapter = this.requireAdapter();
    const dryRun = options.dryRun ?? this.defaultDryRun();
    if (!adapter.listPendingLocalPayments) {
      throw new Error('Reconciliation adapter does not implement listPendingLocalPayments');
    }

    const page = await adapter.listPendingLocalPayments({
      limit: options.limit ?? 50,
      cursor: options.cursor,
    });

    const discrepancies: StripeReconciliationDiscrepancy[] = [];
    for (const local of page.items) {
      const pi = await this.stripe.paymentIntents.retrieve(local.paymentIntentId);
      discrepancies.push(...this.diffPayment(pi, local));
    }

    const corrected = await this.maybeCorrect(discrepancies, dryRun);
    this.emit(discrepancies);
    return {
      dryRun,
      checked: page.items.length,
      discrepancies,
      corrected,
    };
  }

  private diffPayment(
    pi: Stripe.PaymentIntent,
    local: StripeLocalPaymentRecord | null,
  ): StripeReconciliationDiscrepancy[] {
    const discrepancies: StripeReconciliationDiscrepancy[] = [];
    const stripePaid = pi.status === 'succeeded';

    if (!local) {
      if (stripePaid) {
        discrepancies.push({
          kind: 'missing_local_payment',
          resourceType: 'payment_intent',
          resourceId: pi.id,
          stripeStatus: pi.status,
          details: {
            amount: pi.amount,
            currency: pi.currency,
          },
        });
      }
      return discrepancies;
    }

    const localPaid = local.status === 'paid';
    if (stripePaid && !localPaid) {
      discrepancies.push({
        kind: 'payment_paid_locally_unpaid',
        resourceType: 'payment_intent',
        resourceId: pi.id,
        stripeStatus: pi.status,
        localStatus: local.status,
      });
    }

    if (!stripePaid && localPaid) {
      discrepancies.push({
        kind: 'payment_unpaid_locally_paid',
        resourceType: 'payment_intent',
        resourceId: pi.id,
        stripeStatus: pi.status,
        localStatus: local.status,
      });
    }

    if (typeof local.amount === 'number' && local.amount !== pi.amount) {
      discrepancies.push({
        kind: 'amount_mismatch',
        resourceType: 'payment_intent',
        resourceId: pi.id,
        details: { stripeAmount: pi.amount, localAmount: local.amount },
      });
    }

    if (
      typeof local.currency === 'string' &&
      local.currency.trim() &&
      local.currency.trim().toLowerCase() !== pi.currency
    ) {
      discrepancies.push({
        kind: 'currency_mismatch',
        resourceType: 'payment_intent',
        resourceId: pi.id,
        details: { stripeCurrency: pi.currency, localCurrency: local.currency },
      });
    }

    const stripeAccount =
      typeof pi.on_behalf_of === 'string'
        ? pi.on_behalf_of
        : typeof pi.transfer_data?.destination === 'string'
          ? pi.transfer_data.destination
          : null;

    if (
      local.connectedAccountId !== undefined &&
      (local.connectedAccountId ?? null) !== (stripeAccount ?? null)
    ) {
      discrepancies.push({
        kind: 'connected_account_mismatch',
        resourceType: 'payment_intent',
        resourceId: pi.id,
        details: {
          stripeConnectedAccountId: stripeAccount,
          localConnectedAccountId: local.connectedAccountId,
        },
      });
    }

    if (
      typeof local.refundedAmount === 'number' &&
      typeof pi.amount_received === 'number' &&
      local.refundedAmount > 0 &&
      pi.amount_received + local.refundedAmount !== pi.amount &&
      pi.amount_received !== pi.amount - local.refundedAmount
    ) {
      discrepancies.push({
        kind: 'refund_mismatch',
        resourceType: 'payment_intent',
        resourceId: pi.id,
        details: {
          stripeAmount: pi.amount,
          stripeAmountReceived: pi.amount_received,
          localRefundedAmount: local.refundedAmount,
        },
      });
    }

    return discrepancies;
  }

  private async maybeCorrect(
    discrepancies: StripeReconciliationDiscrepancy[],
    dryRun: boolean,
  ): Promise<number> {
    if (dryRun || discrepancies.length === 0) return 0;
    const adapter = this.requireAdapter();
    if (!adapter.applyCorrection) {
      this.logger.warn(
        'Reconciliation found discrepancies but adapter has no applyCorrection; leaving dry-run safe.',
      );
      return 0;
    }

    let corrected = 0;
    for (const item of discrepancies) {
      await adapter.applyCorrection(item);
      corrected += 1;
    }
    return corrected;
  }

  private emit(discrepancies: StripeReconciliationDiscrepancy[]): void {
    if (!this.observability || discrepancies.length === 0) return;
    const counts = new Map<string, number>();
    for (const item of discrepancies) {
      counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
    }
    for (const [kind, count] of counts) {
      this.observability.recordReconciliation({ kind, count });
    }
  }

  private defaultDryRun(): boolean {
    return this.options.reconciliation?.dryRun !== false;
  }

  private requireAdapter(): StripeReconciliationAdapter {
    if (!this.adapter) {
      throw new Error(
        'Reconciliation requires reconciliation.adapter (StripeReconciliationAdapter).',
      );
    }
    return this.adapter;
  }
}
