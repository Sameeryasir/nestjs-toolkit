export type StripeReconciliationKind =
  | 'missing_local_payment'
  | 'payment_paid_locally_unpaid'
  | 'payment_unpaid_locally_paid'
  | 'amount_mismatch'
  | 'currency_mismatch'
  | 'subscription_status_mismatch'
  | 'refund_mismatch'
  | 'connected_account_mismatch';

export type StripeLocalPaymentStatus =
  | 'paid'
  | 'unpaid'
  | 'failed'
  | 'canceled'
  | 'unknown'
  | (string & {});

export interface StripeLocalPaymentRecord {
  paymentIntentId: string;
  status: StripeLocalPaymentStatus;
  amount?: number;
  currency?: string;
  connectedAccountId?: string | null;
  refundedAmount?: number;
}

export interface StripeLocalSubscriptionRecord {
  subscriptionId: string;
  status: string;
  customerId?: string | null;
}

export interface StripeReconciliationDiscrepancy {
  kind: StripeReconciliationKind;
  resourceType: 'payment_intent' | 'subscription';
  resourceId: string;
  stripeStatus?: string;
  localStatus?: string;
  details?: Record<string, unknown>;
}

export interface StripeReconciliationReport {
  dryRun: boolean;
  checked: number;
  discrepancies: StripeReconciliationDiscrepancy[];
  corrected: number;
}

export interface StripeReconciliationListResult<T> {
  items: T[];
  nextCursor?: string;
}

export interface StripeReconciliationAdapter {
  findLocalPayment(
    paymentIntentId: string,
  ): Promise<StripeLocalPaymentRecord | null> | StripeLocalPaymentRecord | null;

  listPendingLocalPayments?(params?: {
    limit?: number;
    cursor?: string;
  }): Promise<StripeReconciliationListResult<StripeLocalPaymentRecord>>;

  findLocalSubscription?(
    subscriptionId: string,
  ):
    | Promise<StripeLocalSubscriptionRecord | null>
    | StripeLocalSubscriptionRecord
    | null;

  applyCorrection?(
    discrepancy: StripeReconciliationDiscrepancy,
  ): Promise<void> | void;
}

export interface StripeReconciliationOptions {
  adapter: StripeReconciliationAdapter;
  dryRun?: boolean;
}
