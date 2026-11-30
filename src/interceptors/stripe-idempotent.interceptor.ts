import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { STRIPE_IDEMPOTENT } from '../decorators/stripe-idempotent.decorator';
import {
  buildStripeIdempotencyKey,
  stripeIdempotencyAls,
} from '../utils/stripe-idempotency';

@Injectable()
export class StripeIdempotentInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const template = this.reflector.get<string | undefined>(
      STRIPE_IDEMPOTENT,
      context.getHandler(),
    );

    if (!template) {
      return next.handle();
    }

    const args = context.getArgs();
    const values = this.collectValues(args);
    const key = buildStripeIdempotencyKey(template, values);

    return new Observable((subscriber) => {
      const subscription = stripeIdempotencyAls.run({ key }, () =>
        next.handle().subscribe({
          next: (value) => subscriber.next(value),
          error: (error) => subscriber.error(error),
          complete: () => subscriber.complete(),
        }),
      );
      return () => subscription.unsubscribe();
    });
  }

  private collectValues(args: unknown[]): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const arg of args) {
      if (!arg || typeof arg !== 'object' || Array.isArray(arg) || Buffer.isBuffer(arg)) {
        continue;
      }
      Object.assign(values, arg as Record<string, unknown>);
    }
    return values;
  }
}
