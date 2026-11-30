import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';

@Injectable()
export class StripeInvoiceService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.invoices.retrieve(id, {}, options);
  }

  list(params: Stripe.InvoiceListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.invoices.list(params, options);
  }

  pay(id: string, params?: Stripe.InvoicePayParams, options?: Stripe.RequestOptions) {
    return this.stripe.invoices.pay(id, params, options);
  }

  voidInvoice(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.invoices.voidInvoice(id, {}, options);
  }
}
