# Retry / backoff guidance

## When to retry
Retry transient Stripe failures:
- rate limits (`429`)
- network/connection errors
- `5xx` API errors

Do **not** blindly retry:
- card declines
- invalid request (`400`)
- auth/permission errors

## Toolkit helper

```ts
import { withStripeRetry } from '@neststripe/kit';

const paymentIntent = await withStripeRetry(
  () => payments.chargeOrder({ orderId: 'ord_1', amount: 2000 }),
  { retries: 3, minDelayMs: 200, maxDelayMs: 4000 },
);
```

## Webhook processing
Prefer outbox pattern (`examples/webhook-outbox`):
1. verify + enqueue
2. process asynchronously
3. backoff on business handler failures

Stripe will also retry your webhook endpoint if it returns non-2xx. Keep endpoint fast and idempotent.
