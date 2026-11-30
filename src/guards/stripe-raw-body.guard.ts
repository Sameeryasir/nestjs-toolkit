import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

@Injectable()
export class StripeRawBodyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ rawBody?: Buffer }>();
    if (request?.rawBody && Buffer.isBuffer(request.rawBody) && request.rawBody.length > 0) {
      return true;
    }

    const isProd = process.env.NODE_ENV === 'production';
    const message =
      'Stripe webhook rawBody is missing. Use NestFactory.create(AppModule, { rawBody: true }) and do not parse the body before verification.';

    if (isProd) {
      throw new InternalServerErrorException(message);
    }
    throw new BadRequestException(message);
  }
}

export function assertStripeRawBodyEnabled(app: {
  getHttpAdapter?: () => { getInstance?: () => unknown };
}): void {
  if (process.env.NODE_ENV !== 'production') return;
  const flag = (app as { rawBody?: boolean }).rawBody;
  if (flag === false) {
    throw new Error(
      'Stripe webhooks require rawBody in production. Create the app with NestFactory.create(AppModule, { rawBody: true }).',
    );
  }
}
