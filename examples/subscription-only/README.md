# Subscription-only recipe

Minimal Nest wiring for Stripe subscriptions.

1. Copy into a NestJS app
2. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`
3. Keep `{ rawBody: true }`
4. Webhook: `POST /stripe/webhooks`
5. Health: `GET /stripe/health`

Flow: `findOrCreate` customer → `startPlan` → handle subscription/invoice events → optional billing portal.
