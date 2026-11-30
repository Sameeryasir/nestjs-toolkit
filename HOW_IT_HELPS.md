# How NestJS Stripe Kit Helps

This package (`@neststripe/kit`) is a **NestJS toolkit for Stripe**, not a full billing product.

It removes the boring, easy-to-break wiring so you can focus on your business logic: mark orders paid, start subscriptions, handle Connect, and react to Stripe events safely.

---

## The problem it solves

Without a toolkit, every Nest + Stripe app usually rebuilds the same pieces:

1. Create a Stripe client and put it in Nest DI
2. Enable `rawBody` and verify webhook signatures
3. Route webhook events to handlers
4. Avoid processing the same event twice
5. Wrap PaymentIntents, Checkout, Customers, Subscriptions, etc.
6. Handle Connect accounts, tax, meters, disputes, refunds
7. Keep secrets out of logs
8. Add retries, health checks, and idempotency

That is a lot of boilerplate. Mistakes here cause real money bugs: missed webhooks, double charges, broken signatures, or race conditions.

This kit gives you those pieces in one Nest-friendly package.

---

## Simple analogy

Think of Stripe as the **payment engine**.

Think of this kit as the **Nest adapter kit**:

- plugs Stripe into Nest modules
- gives you ready services and decorators
- watches the webhook door
- helps you process events without rewriting glue code every project

You still own your database, orders, and product rules. The kit does not replace your app.

---

## What you get

### 1) Fast Nest setup

```ts
StripeModule.forRootAsync({
  global: true,
  webhook: { enabled: true, path: 'stripe/webhooks' },
  exceptionFilter: true,
  healthCheck: { enabled: true },
  useFactory: (config) => ({
    apiKey: config.getOrThrow('STRIPE_SECRET_KEY'),
    webhookSecret: config.getOrThrow('STRIPE_WEBHOOK_SECRET'),
  }),
})
```

Also keep:

```ts
NestFactory.create(AppModule, { rawBody: true })
```

### 2) Less payment boilerplate

Instead of hand-writing Stripe SDK calls everywhere:

```ts
await payments.chargeOrder({ orderId, amount: 2000 });
await payments.payForUser({ userId, email, amount: 2000, orderId });
await payments.refundPayment('pi_123');
await checkout.createOneTimePayment({ orderId, amount: 2000, successUrl, cancelUrl });
await paymentLinks.createForPrice({ priceId: 'price_123' });
await subscriptions.startPlan({ customerId, priceId });
await customers.findOrCreate({ email, userId });
```

### 3) Clean webhook handlers

```ts
@OnPaymentSucceeded()
onPaid(event: TypedStripeEvent<'payment_intent.succeeded'>) {
  const paymentIntent = assertPaymentIntentEvent(event);
  // mark order paid in YOUR database
}

@OnCheckoutCompleted()
onCheckout(event: TypedStripeEvent<'checkout.session.completed'>) {
  const session = assertCheckoutSessionEvent(event);
}
```

You can still use the generic `@OnStripeEvent('...')` decorator.

### 4) Safer webhook processing

Stripe can deliver the same event more than once.

The kit supports atomic claim stores so one worker claims an event, processes it, then marks complete/failed:

- in-memory (local/dev)
- Redis / Prisma / TypeORM adapters (production)

Optional:

- ACK after handlers (default)
- ACK after durable claim (`after-claim`)
- BullMQ queue processing
- replay failed events from a trusted service/job

Important: delivery is still **at-least-once**. Your business handlers must stay **idempotent**.

### 5) Broader Stripe surface without reinventing wrappers

Ready services for common Stripe areas:

- Payments, customers, subscriptions, checkout, Payment Links
- SetupIntents, payment methods, invoices, billing portal
- Connect helpers
- Products, prices, coupons, promotion codes
- Disputes, balance, transfers, payouts
- Tax calculations
- Billing meters / usage events

### 6) Production extras when you need them

- Multi-tenant Stripe clients from **trusted app context** (not unverified frontend IDs)
- Reconciliation checks (dry-run by default; no auto charge/refund)
- Observability hooks (Nest logger / in-memory / optional OpenTelemetry)
- Money helpers (`StripeMoney`) and list iterators
- Safe responses / redacted logging helpers
- Retries helper
- CLI: `init`, `doctor`, `validate`, `generate`

---

## Before vs after

### Before (typical DIY)

- Manual Stripe client provider
- Manual webhook controller + signature verify
- Manual switch/if for event types
- Easy race in “check processed → handle → mark processed”
- Copy/paste helpers for refunds, checkout, Connect
- Easy to forget `rawBody: true`

### After (with this kit)

- One module registration
- Auto webhook route + verify
- Decorators for events
- Optional atomic event claim path
- High-level helpers for common flows
- CLI to scaffold and check setup mistakes

---

## How it helps in real projects

| Situation | How the kit helps |
|---|---|
| New Nest app needs Stripe quickly | `neststripe init` + module wiring |
| Webhooks fail signature checks | Guard + docs remind you about `rawBody` |
| Same Stripe event arrives twice | Event store claim / dedupe path |
| You only need Checkout | Checkout service + recipe + handlers |
| Marketplace / Connect | Connect helpers + destination/direct charge helpers |
| SaaS subscriptions | Subscription helpers + lifecycle decorators |
| Usage billing | Billing meter helpers |
| Multi-tenant SaaS | Tenant manager with trusted context |
| Stripe paid but DB unpaid | Reconciliation dry-run reports |
| Setup mistakes before launch | `neststripe doctor` / `validate` |

---

## What it does **not** do

- It is **not** a full billing product (no plans UI, entitlements product, customer dashboard package)
- It does **not** guarantee exactly-once processing
- It does **not** auto-charge, auto-refund, or auto-fix money
- It does **not** replace your order/subscription database
- It does **not** remove the need for idempotent business logic

You still decide:

- when to create charges
- how to mark orders paid
- how to store customers and entitlements
- which tenant credentials are trusted

---

## Mental model (one flow)

1. Your API creates a PaymentIntent / Checkout Session / Payment Link using kit services
2. Customer pays in Stripe Checkout / Elements
3. Stripe sends a webhook to `/stripe/webhooks`
4. Kit verifies signature
5. Kit claims the event (if event store enabled)
6. Your `@OnPaymentSucceeded()` / `@OnCheckoutCompleted()` handler runs
7. You update your database
8. Kit marks the event completed (or failed for retry/replay)

That is the core value: **less glue, safer defaults, Nest-native Stripe DX**.

---

## Quick start checklist

1. Install:

```sh
npm install @neststripe/kit stripe@^18
```

2. Scaffold (optional):

```sh
npx neststripe init
npx neststripe doctor
```

3. Enable raw body:

```ts
const app = await NestFactory.create(AppModule, { rawBody: true });
```

4. Put business logic in event handlers (not only in browser success redirects)

5. In production, replace in-memory event store with Redis/Prisma/TypeORM

---

## Bottom line

This kit helps Nest developers integrate Stripe **faster and safer** by providing:

- module + DI wiring
- webhook handling
- high-level payment helpers
- optional reliability and production tools

You keep full control of your product. Stripe handles money movement. This kit connects the two inside NestJS.
