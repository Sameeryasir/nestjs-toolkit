import { BadRequestException } from '@nestjs/common';
import type Stripe from 'stripe';
import {
  asTypedStripeEvent,
  getEventObject,
  type KnownStripeEventType,
  type StripeEventObjectMap,
  type TypedStripeEvent,
} from '../events/stripe-event-types';

export function assertStripeEventObject(
  event: { type: string; data?: { object?: { object?: string } } },
  expectedObject: string,
): asserts event is { type: string; data: { object: { object: string } } } {
  const objectType = event?.data?.object?.object;
  if (objectType !== expectedObject) {
    throw new BadRequestException(
      `Expected Stripe event object "${expectedObject}" but received "${objectType ?? 'unknown'}" for event type "${event?.type ?? 'unknown'}"`,
    );
  }
}

export function assertTypedStripeEvent<T extends KnownStripeEventType>(
  event: { type: string; data: { object: unknown } },
  type: T,
  expectedObject?: string,
): TypedStripeEvent<T> {
  const typed = asTypedStripeEvent(event, type);
  if (expectedObject) {
    assertStripeEventObject(typed as { type: string; data: { object: { object?: string } } }, expectedObject);
  }
  return typed;
}

export function getAssertedEventObject<T extends KnownStripeEventType>(
  event: { type: string; data: { object: unknown } },
  type: T,
  expectedObject: string,
): StripeEventObjectMap[T] {
  const typed = assertTypedStripeEvent(event, type, expectedObject);
  return getEventObject(typed);
}

export function assertPaymentIntentEvent(
  event: { type: string; data: { object: unknown } },
  type: Extract<KnownStripeEventType, `payment_intent.${string}`> = 'payment_intent.succeeded',
): Stripe.PaymentIntent {
  return getAssertedEventObject(event, type, 'payment_intent') as Stripe.PaymentIntent;
}

export function assertCheckoutSessionEvent(
  event: { type: string; data: { object: unknown } },
  type: Extract<KnownStripeEventType, `checkout.session.${string}`> = 'checkout.session.completed',
): Stripe.Checkout.Session {
  return getAssertedEventObject(event, type, 'checkout.session') as Stripe.Checkout.Session;
}

export function assertSubscriptionEvent(
  event: { type: string; data: { object: unknown } },
  type: Extract<
    KnownStripeEventType,
    `customer.subscription.${string}`
  > = 'customer.subscription.updated',
): Stripe.Subscription {
  return getAssertedEventObject(event, type, 'subscription') as Stripe.Subscription;
}
