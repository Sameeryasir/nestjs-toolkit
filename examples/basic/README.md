# Basic example

Copy into a NestJS app with `@nestjs/config` installed.

1. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`
2. Install this kit (`npm pack` from repo root, or publish)
3. Keep `{ rawBody: true }` in `NestFactory.create`
4. Point Stripe webhooks to `POST /stripe/webhooks`

Includes:

- auto webhook + `@OnStripeEvent`
- in-memory dedupe (replace with Redis/DB in production)
- helpers: charge, checkout, subscription, billing portal
