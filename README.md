# NestJS Stripe Kit

Independent NestJS Stripe **toolkit**: module wiring, auto webhooks, `@OnStripeEvent`, dedupe hooks, common resource services, and request-option helpers. Not affiliated with or endorsed by Stripe or NestJS.

This is a toolkit for Nest developers integrating Stripe — not a full billing product.

## Develop locally

Node.js 20+ (22 recommended). Run `npm install`, `npm test`, and `npm pack --dry-run`. Tests use mocks and locally generated webhook signatures; they do not charge cards or call Stripe. Targets Stripe SDK 18 and NestJS 10/11.

## CLI

```sh
npx neststripe init
npx neststripe doctor
npx neststripe validate
npx neststripe generate handlers
npx neststripe generate reconciliation-adapter
npx neststripe generate event-store-prisma
npx neststripe generate event-store-typeorm
```

`init` scaffolds module wiring, lifecycle handlers, event-store defaults, env example, and a `rawBody` main snippet.  
`doctor` / `validate` check setup mistakes without printing secrets.

## Install after publishing

```sh
npm install @neststripe/kit stripe@^18
```

For local testing use `npm pack` then install the generated tarball in a NestJS app.

## Module defaults

```ts
StripeModule.forRoot({
  apiKey,
  defaults: {
    currency: 'usd',
    statementDescriptorSuffix: 'MYSHOP',
  },
})
```

## Test kit + payload guards

```ts
import {
  createSignedWebhookEvent,
  assertPaymentIntentEvent,
} from '@neststripe/kit';

const signed = createSignedWebhookEvent({ type: 'payment_intent.succeeded' });
const event = JSON.parse(signed.payload);
const paymentIntent = assertPaymentIntentEvent(event);
```

## Quick start

```ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  StripeModule,
  InMemoryStripeWebhookDedupe,
} from '@neststripe/kit';

@Module({
  imports: [
    ConfigModule.forRoot(),
    StripeModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      global: true,
      webhook: { enabled: true, path: 'stripe/webhooks' },
      exceptionFilter: true,
      healthCheck: { enabled: true, path: 'stripe/health' },
      logging: true,
      webhookDedupe: { useClass: InMemoryStripeWebhookDedupe },
      useFactory: (config: ConfigService) => ({
        apiKey: config.getOrThrow<string>('STRIPE_SECRET_KEY'),
        webhookSecret: config.getOrThrow<string>('STRIPE_WEBHOOK_SECRET'),
      }),
    }),
  ],
})
export class AppModule {}
```

```ts
const app = await NestFactory.create(AppModule, { rawBody: true });
```

Exempt `/stripe/webhooks` from auth guards; keep Stripe signature verification.

## Toolkit surface

| Area | What you get |
|---|---|
| Module | `forRoot` / `forRootAsync`, optional global |
| Webhooks | Auto route, signature verify, clear guardrail errors |
| Events | `@OnStripeEvent` + typed `getEventObject` / `TypedStripeEvent` |
| Dedupe / claim | Atomic event store + legacy dedupe shim; optional BullMQ; replay service |
| Payments | charge/confirm/capture/refund + `payForUser` |
| Idempotency | `@StripeIdempotent('order-:id')` + key helpers |
| Checkout | Sessions + `createOneTimePayment` + checkout recipe |
| Payment Links | `createForPrice` / `createOneTime` shareable links |
| Raw body | production `StripeRawBodyGuard` on auto webhooks |
| Subscriptions | CRUD + `startPlan` / `cancelAtPeriodEnd` |
| Customers | CRUD + `search` + `findOrCreate` / `sync` |
| Payment methods | attach / detach / list / retrieve |
| SetupIntents | save cards for later (`saveCardForLater`) |
| Billing portal | `openCustomerPortal` |
| Invoices | retrieve / list / pay / void |
| Products / Prices | CRUD + `createWithPrice` / one-time + recurring helpers |
| Coupons / Promo codes | percent/amount-off helpers + promotion codes |
| Disputes | retrieve/list/update + submit/stage evidence |
| Balance / Transfers / Payouts | balance, transfers, reversals, payouts |
| Tax | calculations, tax rates/codes, tax settings/transactions |
| Billing meters | meters + usage events (not legacy usage records) |
| Money / lists | `StripeMoney` + `stripeListToArray` / `iterateStripeList` |
| Multi-tenant | `StripeTenantManager` + trusted `runWithStripeTenant` context |
| Reconciliation | adapter-based checks, **dry-run default**, no auto charges/refunds |
| Lifecycle DX | `@OnPaymentSucceeded`, `@OnCheckoutCompleted`, … |
| Observability | Nest logger / in-memory / optional OpenTelemetry adapters |
| Connect | `forConnectedAccount`, onboarding links, destination/direct charges |
| Config | fail-fast API key / webhook secret validation at boot |
| Health | `GET /stripe/health` + `StripeHealthService` |
| Logging | safe interceptor + optional Stripe client call logs |
| Errors | optional `StripeExceptionFilter` |
| Escape hatch | `@InjectStripe()` + `stripeRequestOptions()` |
| Recipes | `examples/checkout-only`, `examples/subscription-only` |
| CLI | `init`, `doctor`, `validate`, `generate *` |
| Test kit | `createSignedWebhookEvent()` |
| Payload guards | `assertPaymentIntentEvent` / checkout / subscription |
| Defaults | module `defaults.currency` + statement descriptor |
| Env examples | Zod/Joi schemas in `examples/env-schema` |
| Secret rotation | `webhookSecret` + `webhookSecrets[]` |
| Connect status | `isOnboardingComplete` / `checkOnboardingComplete` |
| Safe responses | `toSafeStripeResponse()` strips secrets |
| Retries | `withStripeRetry()` + outbox example |

## High-level helpers

```ts
await payments.chargeOrder({ orderId, amount: 2000 });
await payments.payForUser({ userId, email, amount: 2000, orderId });
await payments.confirmPaymentIntent('pi_123');
await payments.authorizeOrder({ orderId, amount: 2000 });
await payments.captureOrder('pi_123');
await payments.refundPayment('pi_123');
await payments.refundPayment('pi_123', { amount: 500, reason: 'requested_by_customer' });
await setupIntents.saveCardForLater({ customerId: 'cus_123' });
await checkout.createOneTimePayment({ orderId, amount: 2000, successUrl, cancelUrl });
await subscriptions.startPlan({ customerId, priceId });
await portal.openCustomerPortal({ customerId, returnUrl });

const { product, price } = await products.createWithPrice({
  name: 'Pro',
  amount: 2000,
  interval: 'month',
});
await coupons.createPercentOff({ percentOff: 20, duration: 'once' });
await promotionCodes.createForCoupon({ couponId: 'coup_123', code: 'SAVE20' });
await tax.calculate({
  lineItems: [{ amount: 2000, reference: 'sku_1' }],
  customerId: 'cus_123',
});
await meters.recordUsage({ eventName: 'api_call', customerId: 'cus_123', value: 1 });
await balance.transferToConnectedAccount({ amount: 1000, destination: 'acct_123' });
await paymentLinks.createForPrice({ priceId: 'price_123' });
await paymentLinks.createOneTime({
  amount: 2500,
  productName: 'Workshop seat',
  afterCompletionUrl: 'https://example.com/thanks',
});
```

```ts
import { StripeMoney, stripeListToArray } from '@neststripe/kit';

StripeMoney.toMinorUnits(19.99, 'usd'); // 1999
await stripeListToArray(prices.list({ limit: 100 }), { max: 500 });

const { customer, created } = await customers.findOrCreate({
  email: 'user@example.com',
  userId: 'user_123',
  name: 'Ada',
});
```

Use server-side trusted amounts only. Confirm payment success via webhooks, not browser redirects.

## `@OnStripeEvent` + typed objects

```ts
import {
  OnStripeEvent,
  getEventObject,
  type TypedStripeEvent,
} from '@neststripe/kit';

@Injectable()
export class BillingHandlers {
  @OnStripeEvent('payment_intent.succeeded')
  onPaid(event: TypedStripeEvent<'payment_intent.succeeded'>) {
    const paymentIntent = getEventObject(event);
  }

  @OnStripeEvent('customer.subscription.deleted')
  onCancel(event: TypedStripeEvent<'customer.subscription.deleted'>) {
    const subscription = getEventObject(event);
  }
}
```

Register the class as a normal Nest provider.

## Webhook reliability (atomic claim)

Stripe delivery is **at-least-once**. Handlers must be idempotent. Prefer the atomic event store over legacy dedupe:

```ts
import { InMemoryStripeWebhookEventStore } from '@neststripe/kit';

StripeModule.forRoot({
  apiKey,
  webhookSecret,
  webhook: {
    enabled: true,
    // default: wait for handlers, then ACK Stripe
    ackMode: 'after-handlers',
    // opt-in: ACK right after a durable claim (use with fast ACK / queue)
    // ackMode: 'after-claim',
  },
  webhookEventStore: { useClass: InMemoryStripeWebhookEventStore },
})
```

Production adapters: `RedisStripeWebhookEventStore`, `PrismaStripeWebhookEventStore`, `TypeOrmStripeWebhookEventStore`.

Legacy `webhookDedupe` (`isProcessed` / `markProcessed`) still works via a compatibility shim with weaker concurrency guarantees.

### Optional BullMQ queue

```ts
StripeModule.forRoot({
  apiKey,
  webhookSecret,
  webhook: { enabled: true, ackMode: 'after-claim' },
  webhookEventStore: { useClass: InMemoryStripeWebhookEventStore },
  webhookQueue: {
    enabled: true,
    connection: { host: '127.0.0.1', port: 6379 },
    concurrency: 5,
  },
})
```

Install optional peer: `npm install bullmq`. Queue stays off unless `webhookQueue.enabled` is true.

### Replay failed events

```ts
await replay.listFailed();
await replay.replay('evt_123');
await replay.replayFailed(20);
```

Call from trusted admin/jobs only — no public unauthenticated replay route is registered.

## Multi-tenant (trusted context only)

Never trust tenant IDs from an unverified frontend alone. Resolve tenant in your auth layer, then:

```ts
import {
  StripeTenantManager,
  runWithStripeTenant,
} from '@neststripe/kit';

StripeModule.forRoot({
  apiKey,
  multiTenant: {
    provider: { useValue: myCredentialProvider },
    cacheTtlMs: 60_000,
  },
})

await runWithStripeTenant(tenantId, async () => {
  const { stripe, requestOptions } = await tenants.forCurrentTenant();
  await stripe.customers.list({}, requestOptions());
});
```

Independent Stripe account credentials and Connect `stripeAccount` are both supported. The global module client is never mutated.

## Reconciliation (dry-run by default)

```ts
StripeModule.forRoot({
  apiKey,
  reconciliation: {
    adapter: { useClass: MyReconciliationAdapter },
    dryRun: true,
  },
})

const report = await reconciliation.checkPayment('pi_123');
await reconciliation.reconcilePendingPayments({ limit: 50 });
```

Corrections run only when `dryRun: false` **and** your adapter implements `applyCorrection`. The toolkit never auto-charges or auto-refunds.

## Lifecycle decorators

Shortcuts over `@OnStripeEvent` (same dispatcher):

```ts
@OnPaymentSucceeded()
@OnPaymentFailed()
@OnCheckoutCompleted()
@OnSubscriptionCreated()
@OnSubscriptionUpdated()
@OnSubscriptionCanceled()
@OnInvoicePaid()
@OnInvoicePaymentFailed()
@OnRefundCreated()
@OnDisputeCreated()
@OnPayoutPaid()
@OnPayoutFailed()
```

Webhook delivery is at-least-once and not guaranteed chronological.

## Observability (optional)

```ts
observability: { useClass: NestLoggerStripeObservability }
// or InMemoryStripeObservability / OpenTelemetryStripeObservability
```

No required deps. Avoids high-cardinality labels and never logs secrets.

## Webhook dedupe (legacy hook)

```ts
import type { StripeWebhookDedupeStore } from '@neststripe/kit';

@Injectable()
export class RedisStripeWebhookDedupe implements StripeWebhookDedupeStore {
  async isProcessed(eventId: string) {
    return this.redis.exists(`stripe:evt:${eventId}`).then(Boolean);
  }
  async markProcessed(eventId: string) {
    await this.redis.set(`stripe:evt:${eventId}`, '1', 'EX', 60 * 60 * 24 * 7);
  }
}
```

`InMemoryStripeWebhookDedupe` is for local/tests only (not multi-instance safe). Prefer `webhookEventStore` for atomic claiming.

## Request options helper

```ts
import { stripeRequestOptions } from '@neststripe/kit';

await customers.retrieve(
  'cus_123',
  stripeRequestOptions({ idempotencyKey: 'get-cus-123', stripeAccount: 'acct_xxx' }),
);
```

## Stripe Connect helpers

Marketplace shortcuts for connected accounts:

```ts
import {
  StripeConnectService,
  forConnectedAccount,
} from '@neststripe/kit';

await customers.list({}, forConnectedAccount('acct_123', { idempotencyKey: 'list-1' }));

await connect.createAccount({ type: 'express' });
await connect.createOnboardingLink({
  accountId: 'acct_123',
  refreshUrl: 'https://example.com/reauth',
  returnUrl: 'https://example.com/done',
});

await connect.createDestinationPaymentIntent({
  orderId: 'ord_1',
  amount: 2000,
  connectedAccountId: 'acct_123',
  applicationFeeAmount: 200,
});

await connect.createDirectPaymentIntent('acct_123', {
  amount: 2000,
  currency: 'usd',
}, { idempotencyKey: 'direct-ord_1' });
```

## Error handling

Enable the Nest filter:

```ts
StripeModule.forRoot({ ..., exceptionFilter: true })
```

Stripe SDK errors become clean HTTP JSON:

| Stripe error | HTTP |
|---|---|
| Card error | 402 |
| Invalid request | 400 |
| Auth error | 401 |
| Permission | 403 |
| Rate limit | 429 |
| Idempotency conflict | 409 |
| API / connection | 502 |

Webhooks also return clear Nest errors for missing `rawBody`, missing `stripe-signature`, missing webhook secret, or bad signature.

Manual helper:

```ts
import { rethrowAsNestException } from '@neststripe/kit';

try {
  await payments.chargeOrder({ orderId, amount: 2000 });
} catch (error) {
  rethrowAsNestException(error);
}
```

If an `@OnStripeEvent` handler throws, the event is not marked processed, so Stripe can retry.

## Idempotency decorator

```ts
@StripeIdempotent('order-:orderId')
charge(dto: { orderId: string; amount: number }) {
  return this.payments.chargeOrder({
    orderId: dto.orderId,
    amount: dto.amount,
  });
}
```

Or manually: `buildStripeIdempotencyKey('order-:id', { id })`.

## Checkout recipe

```ts
await checkoutRecipe.startCheckout({
  orderId, amount, email, userId, successUrl, cancelUrl,
});

providers: [
  createCheckoutCompletedHandler(async (session) => {
  }),
]
```

## Webhook secret rotation

```ts
StripeModule.forRoot({
  apiKey,
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  webhookSecrets: [process.env.STRIPE_WEBHOOK_SECRET_OLD!].filter(Boolean),
  webhook: { enabled: true },
})
```

Verification tries current + previous secrets so rotation does not drop events.

## Connect onboarding status

```ts
const status = await connect.checkOnboardingComplete('acct_123');
if (!status.complete) {
}
```

## Safe Stripe responses

```ts
return toSafeStripeResponse(paymentIntent);
```

## Retry / outbox

```ts
await withStripeRetry(() => payments.chargeOrder({ orderId, amount: 2000 }));
```

See:
- `examples/retry-backoff`
- `examples/webhook-outbox` (accept → queue → process with backoff)

## Durable dedupe

```ts
webhookDedupe: { useValue: new RedisStripeWebhookDedupe(redis) }
webhookDedupe: { useValue: new PrismaStripeWebhookDedupe(prisma) }
webhookDedupe: { useValue: new TypeOrmStripeWebhookDedupe(repo) }
```

See `examples/dedupe`.

## Raw body (required for webhooks)

```ts
const app = await NestFactory.create(AppModule, { rawBody: true });
```

Auto webhook controller uses `StripeRawBodyGuard` and fails hard in production if `rawBody` is missing.

## Config validation / health / logging

Boot fails fast on missing/invalid `sk_` / `rk_` keys, invalid `whsec_` secrets, or `webhook.enabled` without `webhookSecret`.

```ts
healthCheck: { enabled: true, path: 'stripe/health' }
logging: true
```

```ts
const health = await stripeHealth.check();
```

## Examples / recipes

- [`examples/basic`](./examples/basic)
- [`examples/checkout-only`](./examples/checkout-only)
- [`examples/subscription-only`](./examples/subscription-only)

## Publishing

Verify npm scope/name, LICENSE, CI, add repository URL in `package.json`, then `npm publish --access public`. Never commit credentials.

## Limitations

Toolkit, not a billing system. No built-in durable DB/Redis store, multi-key registry, or Connect authorization policy. Your app still owns business rules and production dedupe storage. Review in Stripe test mode before production.
