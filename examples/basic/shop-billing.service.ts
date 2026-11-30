import { Injectable } from '@nestjs/common';
import {
  StripeBillingPortalService,
  StripeCheckoutService,
  StripePaymentService,
  StripeSubscriptionService,
  stripeRequestOptions,
} from '@neststripe/kit';

@Injectable()
export class ShopBillingService {
  constructor(
    private readonly payments: StripePaymentService,
    private readonly checkout: StripeCheckoutService,
    private readonly subscriptions: StripeSubscriptionService,
    private readonly portal: StripeBillingPortalService,
  ) {}

  chargeHoodie(orderId: string) {
    return this.payments.chargeOrder({ orderId, amount: 2000, currency: 'usd' });
  }

  openCheckout(orderId: string) {
    return this.checkout.createOneTimePayment({
      orderId,
      amount: 2000,
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    });
  }

  startPro(customerId: string) {
    return this.subscriptions.startPlan({
      customerId,
      priceId: 'price_pro_monthly',
    });
  }

  openPortal(customerId: string) {
    return this.portal.openCustomerPortal(
      { customerId, returnUrl: 'https://example.com/account' },
      stripeRequestOptions({ idempotencyKey: `portal-${customerId}` }),
    );
  }
}
