import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  Logger,
} from '@nestjs/common';
import Stripe from 'stripe';
import { toStripeErrorBody } from '../errors/map-stripe-error';

@Catch(Stripe.errors.StripeError)
export class StripeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(StripeExceptionFilter.name);

  catch(exception: Stripe.errors.StripeError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<{
      status: (code: number) => { json: (body: unknown) => void };
    }>();

    const body = toStripeErrorBody(exception);
    this.logger.warn(
      `Stripe ${body.type}${body.code ? ` (${body.code})` : ''}: ${body.message}` +
        (body.requestId ? ` [requestId=${body.requestId}]` : ''),
    );
    response.status(body.statusCode).json(body);
  }
}
