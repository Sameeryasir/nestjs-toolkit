import type Stripe from 'stripe';

export interface StripeConnectOnboardingStatus {
  complete: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  currentlyDue: string[];
  eventuallyDue: string[];
  pendingVerification: string[];
  disabledReason: string | null;
}

export function getConnectOnboardingStatus(
  account: Stripe.Account,
): StripeConnectOnboardingStatus {
  const requirements = account.requirements;
  const currentlyDue = requirements?.currently_due ?? [];
  const eventuallyDue = requirements?.eventually_due ?? [];
  const pendingVerification = requirements?.pending_verification ?? [];
  const detailsSubmitted = Boolean(account.details_submitted);
  const chargesEnabled = Boolean(account.charges_enabled);
  const payoutsEnabled = Boolean(account.payouts_enabled);
  const complete = detailsSubmitted && chargesEnabled && payoutsEnabled && currentlyDue.length === 0;

  return {
    complete,
    detailsSubmitted,
    chargesEnabled,
    payoutsEnabled,
    currentlyDue,
    eventuallyDue,
    pendingVerification,
    disabledReason: requirements?.disabled_reason ?? null,
  };
}

export function isOnboardingComplete(account: Stripe.Account): boolean {
  return getConnectOnboardingStatus(account).complete;
}
