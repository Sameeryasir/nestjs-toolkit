import { HttpException, HttpStatus } from '@nestjs/common';
import Stripe from 'stripe';

export interface StripeErrorBody {
  statusCode: number;
  error: string;
  message: string;
  code: string | null;
  type: string;
  requestId: string | null;
  declineCode: string | null;
  param: string | null;
}

export function isStripeError(error: unknown): error is Stripe.errors.StripeError {
  return error instanceof Stripe.errors.StripeError;
}

export function mapStripeStatus(error: Stripe.errors.StripeError): number {
  if (error instanceof Stripe.errors.StripeCardError) return HttpStatus.PAYMENT_REQUIRED;
  if (error instanceof Stripe.errors.StripeRateLimitError) return HttpStatus.TOO_MANY_REQUESTS;
  if (error instanceof Stripe.errors.StripeInvalidRequestError) return HttpStatus.BAD_REQUEST;
  if (error instanceof Stripe.errors.StripeAuthenticationError) return HttpStatus.UNAUTHORIZED;
  if (error instanceof Stripe.errors.StripePermissionError) return HttpStatus.FORBIDDEN;
  if (error instanceof Stripe.errors.StripeConnectionError) return HttpStatus.BAD_GATEWAY;
  if (error instanceof Stripe.errors.StripeAPIError) return HttpStatus.BAD_GATEWAY;
  if (error instanceof Stripe.errors.StripeIdempotencyError) return HttpStatus.CONFLICT;
  return HttpStatus.BAD_GATEWAY;
}

export function toStripeErrorBody(error: Stripe.errors.StripeError): StripeErrorBody {
  const card = error instanceof Stripe.errors.StripeCardError ? error : null;
  return {
    statusCode: mapStripeStatus(error),
    error: 'StripeError',
    message: error.message,
    code: error.code ?? null,
    type: error.type,
    requestId: error.requestId ?? null,
    declineCode: card?.decline_code ?? null,
    param: error.param ?? null,
  };
}

export function toStripeHttpException(error: Stripe.errors.StripeError): HttpException {
  const body = toStripeErrorBody(error);
  return new HttpException(body, body.statusCode);
}

export function rethrowAsNestException(error: unknown): never {
  if (isStripeError(error)) {
    throw toStripeHttpException(error);
  }
  throw error;
}
