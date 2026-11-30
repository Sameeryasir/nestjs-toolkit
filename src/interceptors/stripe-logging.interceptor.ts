import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { redactStripeValue } from '../utils/safe-stripe-logger';

@Injectable()
export class StripeLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(StripeLoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<{
      method?: string;
      url?: string;
      headers?: Record<string, unknown>;
      rawBody?: Buffer;
      body?: unknown;
    }>();

    const started = Date.now();
    const method = request?.method ?? 'UNKNOWN';
    const url = request?.url ?? context.getClass().name;

    this.logger.log(
      `→ ${method} ${url} headers=${JSON.stringify(
        redactStripeValue({
          'stripe-signature': request?.headers?.['stripe-signature'] ? '[Present]' : undefined,
          'content-type': request?.headers?.['content-type'],
        }),
      )} body=${JSON.stringify(
        redactStripeValue(
          request?.rawBody
            ? { rawBodyBytes: request.rawBody.length }
            : request?.body,
        ),
      )}`,
    );

    return next.handle().pipe(
      tap({
        next: (response) => {
          this.logger.log(
            `← ${method} ${url} ${Date.now() - started}ms response=${JSON.stringify(
              redactStripeValue(response),
            )}`,
          );
        },
        error: (error) => {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.error(`× ${method} ${url} ${Date.now() - started}ms error=${message}`);
        },
      }),
    );
  }
}
