# Durable webhook claim / dedupe adapters

Prefer atomic `webhookEventStore` (claim/complete/fail). Legacy `webhookDedupe` still works via shim.

## Atomic event store (recommended)

### Redis

```ts
webhookEventStore: {
  useValue: new RedisStripeWebhookEventStore(redis),
}
```

### Prisma

1. Copy `prisma-atomic-event-store.prisma` into your schema and migrate
2. Wire:

```ts
webhookEventStore: {
  useValue: new PrismaStripeWebhookEventStore(prisma),
}
```

Or generate with:

```sh
npx nestjs-stripe generate event-store-prisma
```

### TypeORM

1. Create an entity matching `AtomicStripeWebhookEventRow` in `typeorm-atomic-event-store.entity.ts`
2. Wire repository into `TypeOrmStripeWebhookEventStore`
3. Or generate:

```sh
npx nestjs-stripe generate event-store-typeorm
```

## Legacy dedupe

```ts
webhookDedupe: { useValue: new PrismaStripeWebhookDedupe(prisma) }
```
