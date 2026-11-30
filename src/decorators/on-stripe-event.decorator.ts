import { SetMetadata } from '@nestjs/common';
import { ON_STRIPE_EVENT } from '../stripe.constants';
import type { KnownStripeEventType } from '../events/stripe-event-types';

export type StripeEventName = KnownStripeEventType | (string & {});

export function OnStripeEvent(
  event: StripeEventName,
  ...more: StripeEventName[]
): MethodDecorator {
  const events = [event, ...more];
  return SetMetadata(ON_STRIPE_EVENT, events.length > 0 ? events : ['*']);
}
