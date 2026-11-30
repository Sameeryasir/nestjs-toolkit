# Webhook outbox pattern

Flow:

1. Stripe hits `/stripe/webhooks`
2. Toolkit verifies signature
3. Handler enqueues event into outbox (`pending`)
4. Worker claims rows, processes business logic, marks `processed`
5. Failures use exponential backoff retry (`failed` + `availableAt`)

Why:

- ACK quickly after durable enqueue
- Retry business processing safely
- Avoid losing work if handler crashes mid-way

Use `MemoryStripeOutboxStore` for local demos. Replace with Postgres/Redis in production.

Retry/backoff tip for Stripe API calls in workers:

```ts
import { withStripeRetry } from '@neststripe/kit';

await withStripeRetry(() => payments.getPaymentIntent(id), {
  retries: 3,
  minDelayMs: 200,
  maxDelayMs: 4000,
});
```
