import { Injectable } from '@nestjs/common';
import { StripeCheckoutService, StripeCustomerService } from '@neststripe/kit';

@Injectable()
export class CheckoutBillingService {
  constructor(
    private readonly checkout: StripeCheckoutService,
    private readonly customers: StripeCustomerService,
  ) {}

  async startCheckout(input: {
    orderId: string;
    email: string;
    userId: string;
    amount: number;
  }) {
    const { customer } = await this.customers.findOrCreate({
      email: input.email,
      userId: input.userId,
    });

    return this.checkout.createOneTimePayment({
      orderId: input.orderId,
      amount: input.amount,
      customerId: customer.id,
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    });
  }
}
