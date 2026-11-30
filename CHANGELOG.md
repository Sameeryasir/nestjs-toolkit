# Changelog

## 0.11.0

- Package renamed to `@neststripe/kit` (CLI: `neststripe` / `nestjs-stripe`)

- CLI: `doctor`, `validate`, `generate handlers|reconciliation-adapter|event-store-prisma|event-store-typeorm`
- `StripePaymentLinkService` (`createForPrice`, `createOneTime`, deactivate)
- `InMemoryStripeReconciliationAdapter` for local/testing reconciliation
- Atomic webhook event-store schema examples + generator scaffolds
- `init` scaffold now uses lifecycle decorators, event store, and observability defaults

## 0.10.0

- Multi-tenant `StripeTenantManager` + trusted `runWithStripeTenant` context
- `StripeReconciliationService` (dry-run default) + adapter interface
- Lifecycle decorators (`@OnPaymentSucceeded`, …)
- Optional observability adapters (Nest logger / in-memory / OpenTelemetry)

## 0.9.0

- Products, Prices, Coupons, Promotion Codes
- Disputes, Balance/Transfers/Payouts, Tax, Billing Meters
- `StripeMoney` + list iterators

## 0.8.0

- Atomic webhook event store (claim/complete/fail)
- Optional BullMQ queue + replay service
- ACK modes: `after-handlers` (default) / `after-claim`
