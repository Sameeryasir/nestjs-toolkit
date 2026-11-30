import { Injectable } from '@nestjs/common';
import {
  StripeCustomerService,
  StripeSubscriptionService,
  StripeBillingPortalService,
} from '@neststripe/kit';

@Injectable()
export class SubscriptionBillingService {
  constructor(
    private readonly customers: StripeCustomerService,
    private readonly subscriptions: StripeSubscriptionService,
    private readonly portal: StripeBillingPortalService,
  ) {}

  async startSubscription(input: {
    email: string;
    userId: string;
    priceId: string;
  }) {
    const { customer } = await this.customers.findOrCreate({
      email: input.email,
      userId: input.userId,
    });

    return this.subscriptions.startPlan({
      customerId: customer.id,
      priceId: input.priceId,
    });
  }

  openPortal(customerId: string) {
    return this.portal.openCustomerPortal({
      customerId,
      returnUrl: 'https://example.com/account',
    });
  }
}
