import { SetMetadata } from '@nestjs/common';

export const STRIPE_IDEMPOTENT = 'nestjs-stripe:idempotent-template';

export const StripeIdempotent = (template: string) =>
  SetMetadata(STRIPE_IDEMPOTENT, template);
