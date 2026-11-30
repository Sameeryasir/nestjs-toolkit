import type { Provider } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import Stripe from 'stripe';
import { STRIPE_CLIENT, STRIPE_OPTIONS } from './stripe.constants';
import type { StripeModuleOptions } from './interfaces/stripe-options.interface';
import { validateStripeModuleOptions } from './utils/validate-stripe-options';
import { createLoggingStripeClient } from './utils/safe-stripe-logger';

export const stripeProvider: Provider = {
  provide: STRIPE_CLIENT,
  inject: [STRIPE_OPTIONS],
  useFactory: (options: StripeModuleOptions): Stripe => {
    validateStripeModuleOptions(options);
    const stripe = new Stripe(options.apiKey, {
      maxNetworkRetries: 2,
      ...options.config,
    });
    if (options.logging) {
      return createLoggingStripeClient(stripe, new Logger('StripeClient'));
    }
    return stripe;
  },
};
