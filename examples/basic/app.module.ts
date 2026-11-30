import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  StripeModule,
  InMemoryStripeWebhookDedupe,
} from '@neststripe/kit';
import { BillingHandlers } from './billing.handlers';
import { ShopBillingService } from './shop-billing.service';

@Module({
  imports: [
    ConfigModule.forRoot(),
    StripeModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      global: true,
      webhook: { enabled: true, path: 'stripe/webhooks' },
      exceptionFilter: true,
      webhookDedupe: { useClass: InMemoryStripeWebhookDedupe },
      useFactory: (config: ConfigService) => ({
        apiKey: config.getOrThrow<string>('STRIPE_SECRET_KEY'),
        webhookSecret: config.getOrThrow<string>('STRIPE_WEBHOOK_SECRET'),
      }),
    }),
  ],
  providers: [BillingHandlers, ShopBillingService],
})
export class AppModule {}
