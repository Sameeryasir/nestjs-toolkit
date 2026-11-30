import type Stripe from 'stripe';

export interface StripeEventObjectMap {
  'payment_intent.succeeded': Stripe.PaymentIntent;
  'payment_intent.payment_failed': Stripe.PaymentIntent;
  'payment_intent.canceled': Stripe.PaymentIntent;
  'payment_intent.amount_capturable_updated': Stripe.PaymentIntent;
  'setup_intent.succeeded': Stripe.SetupIntent;
  'setup_intent.setup_failed': Stripe.SetupIntent;
  'checkout.session.completed': Stripe.Checkout.Session;
  'checkout.session.expired': Stripe.Checkout.Session;
  'checkout.session.async_payment_succeeded': Stripe.Checkout.Session;
  'checkout.session.async_payment_failed': Stripe.Checkout.Session;
  'customer.created': Stripe.Customer;
  'customer.updated': Stripe.Customer;
  'customer.deleted': Stripe.Customer | Stripe.DeletedCustomer;
  'customer.subscription.created': Stripe.Subscription;
  'customer.subscription.updated': Stripe.Subscription;
  'customer.subscription.deleted': Stripe.Subscription;
  'customer.subscription.paused': Stripe.Subscription;
  'customer.subscription.resumed': Stripe.Subscription;
  'invoice.paid': Stripe.Invoice;
  'invoice.payment_failed': Stripe.Invoice;
  'invoice.finalized': Stripe.Invoice;
  'invoice.voided': Stripe.Invoice;
  'charge.succeeded': Stripe.Charge;
  'charge.failed': Stripe.Charge;
  'charge.refunded': Stripe.Charge;
  'charge.dispute.created': Stripe.Dispute;
  'account.updated': Stripe.Account;
  'account.application.deauthorized': Stripe.Application;
  'transfer.created': Stripe.Transfer;
  'payout.paid': Stripe.Payout;
  'payout.failed': Stripe.Payout;
}

export type KnownStripeEventType = keyof StripeEventObjectMap;

export type TypedStripeEvent<T extends KnownStripeEventType = KnownStripeEventType> = {
  id: string;
  object: 'event';
  type: T;
  data: {
    object: StripeEventObjectMap[T];
    previous_attributes?: Partial<StripeEventObjectMap[T]>;
  };
  api_version?: string | null;
  created?: number;
  livemode?: boolean;
  pending_webhooks?: number;
  request?: Stripe.Event.Request | null;
};

export function isStripeEventType<T extends KnownStripeEventType>(
  event: { type: string },
  type: T,
): event is TypedStripeEvent<T> {
  return event.type === type;
}

export function getEventObject<T extends KnownStripeEventType>(
  event: TypedStripeEvent<T>,
): StripeEventObjectMap[T];
export function getEventObject(event: { data: { object: unknown } }): unknown;
export function getEventObject(event: { data: { object: unknown } }): unknown {
  return event.data.object;
}

export function asTypedStripeEvent<T extends KnownStripeEventType>(
  event: { type: string; data: { object: unknown } },
  type: T,
): TypedStripeEvent<T> {
  if (event.type !== type) {
    throw new Error(`Expected Stripe event type "${type}" but received "${event.type}"`);
  }
  return event as TypedStripeEvent<T>;
}
