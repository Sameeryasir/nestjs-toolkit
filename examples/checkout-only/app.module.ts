import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StripeModule } from '@neststripe/kit';
import { CheckoutHandlers } from './checkout.handlers';
import { CheckoutBillingService } from './checkout-billing.service';

@Module({
  imports: [
    ConfigModule.forRoot(),
    StripeModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      global: true,
      webhook: { enabled: true, path: 'stripe/webhooks' },
      exceptionFilter: true,
      healthCheck: { enabled: true, path: 'stripe/health' },
      useFactory: (config: ConfigService) => ({
        apiKey: config.getOrThrow<string>('STRIPE_SECRET_KEY'),
        webhookSecret: config.getOrThrow<string>('STRIPE_WEBHOOK_SECRET'),
      }),
    }),
  ],
  providers: [CheckoutHandlers, CheckoutBillingService],
})
export class AppModule {}
