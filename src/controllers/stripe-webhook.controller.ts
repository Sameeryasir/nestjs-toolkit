import {
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { StripeWebhookService } from '../services/stripe-webhook.service';
import { StripeWebhookProcessor } from '../services/stripe-webhook-processor.service';
import { DEFAULT_WEBHOOK_PATH } from '../stripe.constants';
import { StripeRawBodyGuard } from '../guards/stripe-raw-body.guard';

type RawBodyRequestLike = {
  rawBody?: Buffer;
};

@Controller()
@UseGuards(StripeRawBodyGuard)
export class StripeWebhookController {
  constructor(
    private readonly webhooks: StripeWebhookService,
    private readonly processor: StripeWebhookProcessor,
  ) {}

  @Post()
  @HttpCode(200)
  async handle(
    @Req() req: RawBodyRequestLike,
    @Headers('stripe-signature') signature: string,
  ) {
    const event = this.webhooks.verify(req.rawBody as Buffer, signature);
    return this.processor.processVerifiedEvent(event);
  }
}

export function applyStripeWebhookPath(path?: string): void {
  const normalized = (path ?? DEFAULT_WEBHOOK_PATH).replace(/^\//, '');
  Reflect.defineMetadata(PATH_METADATA, normalized, StripeWebhookController);
}
