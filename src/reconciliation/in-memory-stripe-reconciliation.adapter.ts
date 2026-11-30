import { Injectable } from '@nestjs/common';
import type {
  StripeLocalPaymentRecord,
  StripeLocalSubscriptionRecord,
  StripeReconciliationAdapter,
  StripeReconciliationDiscrepancy,
  StripeReconciliationListResult,
} from '../interfaces/stripe-reconciliation.interface';

@Injectable()
export class InMemoryStripeReconciliationAdapter implements StripeReconciliationAdapter {
  private readonly payments = new Map<string, StripeLocalPaymentRecord>();
  private readonly subscriptions = new Map<string, StripeLocalSubscriptionRecord>();
  readonly corrections: StripeReconciliationDiscrepancy[] = [];

  seedPayment(record: StripeLocalPaymentRecord): void {
    this.payments.set(record.paymentIntentId, { ...record });
  }

  seedSubscription(record: StripeLocalSubscriptionRecord): void {
    this.subscriptions.set(record.subscriptionId, { ...record });
  }

  findLocalPayment(paymentIntentId: string): StripeLocalPaymentRecord | null {
    return this.payments.get(paymentIntentId) ?? null;
  }

  listPendingLocalPayments(params?: {
    limit?: number;
    cursor?: string;
  }): Promise<StripeReconciliationListResult<StripeLocalPaymentRecord>> {
    const pending = [...this.payments.values()].filter((row) => row.status !== 'paid');
    const start = params?.cursor ? Number(params.cursor) || 0 : 0;
    const limit = params?.limit ?? 50;
    const items = pending.slice(start, start + limit);
    const next = start + limit;
    return Promise.resolve({
      items,
      nextCursor: next < pending.length ? String(next) : undefined,
    });
  }

  findLocalSubscription(subscriptionId: string): StripeLocalSubscriptionRecord | null {
    return this.subscriptions.get(subscriptionId) ?? null;
  }

  applyCorrection(discrepancy: StripeReconciliationDiscrepancy): void {
    this.corrections.push(discrepancy);
    if (discrepancy.resourceType !== 'payment_intent') return;

    if (
      discrepancy.kind === 'payment_paid_locally_unpaid' ||
      discrepancy.kind === 'missing_local_payment'
    ) {
      const existing = this.payments.get(discrepancy.resourceId);
      this.payments.set(discrepancy.resourceId, {
        paymentIntentId: discrepancy.resourceId,
        status: 'paid',
        amount: existing?.amount ?? (discrepancy.details?.amount as number | undefined),
        currency:
          existing?.currency ?? (discrepancy.details?.currency as string | undefined),
        connectedAccountId: existing?.connectedAccountId ?? null,
        refundedAmount: existing?.refundedAmount,
      });
    }
  }

  clear(): void {
    this.payments.clear();
    this.subscriptions.clear();
    this.corrections.length = 0;
  }
}
