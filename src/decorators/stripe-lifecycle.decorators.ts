import { OnStripeEvent } from './on-stripe-event.decorator';

export function OnPaymentSucceeded(): MethodDecorator {
  return OnStripeEvent('payment_intent.succeeded');
}

export function OnPaymentFailed(): MethodDecorator {
  return OnStripeEvent('payment_intent.payment_failed');
}

export function OnCheckoutCompleted(): MethodDecorator {
  return OnStripeEvent('checkout.session.completed');
}

export function OnSubscriptionCreated(): MethodDecorator {
  return OnStripeEvent('customer.subscription.created');
}

export function OnSubscriptionUpdated(): MethodDecorator {
  return OnStripeEvent('customer.subscription.updated');
}

export function OnSubscriptionCanceled(): MethodDecorator {
  return OnStripeEvent('customer.subscription.deleted');
}

export function OnInvoicePaid(): MethodDecorator {
  return OnStripeEvent('invoice.paid');
}

export function OnInvoicePaymentFailed(): MethodDecorator {
  return OnStripeEvent('invoice.payment_failed');
}

export function OnRefundCreated(): MethodDecorator {
  return OnStripeEvent('refund.created');
}

export function OnDisputeCreated(): MethodDecorator {
  return OnStripeEvent('charge.dispute.created');
}

export function OnPayoutPaid(): MethodDecorator {
  return OnStripeEvent('payout.paid');
}

export function OnPayoutFailed(): MethodDecorator {
  return OnStripeEvent('payout.failed');
}
