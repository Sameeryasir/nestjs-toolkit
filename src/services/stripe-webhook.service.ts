import {
  Injectable,
  Inject,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { STRIPE_OPTIONS } from '../stripe.constants';
import type { StripeModuleOptions } from '../interfaces/stripe-options.interface';
import { resolveStripeWebhookSecrets } from '../utils/validate-stripe-options';

@Injectable()
export class StripeWebhookService {
  constructor(
    @InjectStripe() private readonly stripe: Stripe,
    @Inject(STRIPE_OPTIONS) private readonly options: StripeModuleOptions,
  ) {}

  verify(payload: Buffer | string, signature: string): Stripe.Event {
    const secrets = resolveStripeWebhookSecrets(this.options);
    if (secrets.length === 0) {
      throw new InternalServerErrorException(
        'Stripe webhook secret is missing. Set webhookSecret and/or webhookSecrets in StripeModule options.',
      );
    }

    if (signature == null || String(signature).trim() === '') {
      throw new BadRequestException(
        'Missing stripe-signature header. Stripe must send this header for webhook verification.',
      );
    }

    if (payload == null || (typeof payload === 'string' && payload.length === 0)) {
      throw new BadRequestException(
        'Missing webhook payload. Enable NestFactory.create(AppModule, { rawBody: true }) and pass req.rawBody.',
      );
    }

    if (typeof payload !== 'string' && !Buffer.isBuffer(payload)) {
      throw new BadRequestException(
        'Webhook payload must be a Buffer or raw string. Do not JSON.parse the body before verify().',
      );
    }

    let lastDetail = 'unknown error';
    for (const secret of secrets) {
      try {
        return this.stripe.webhooks.constructEvent(payload, signature, secret);
      } catch (error) {
        lastDetail = error instanceof Error ? error.message : 'unknown error';
      }
    }

    throw new BadRequestException(
      `Invalid Stripe webhook signature (${lastDetail}). Check webhookSecret/webhookSecrets rotation and raw body handling.`,
    );
  }
}
