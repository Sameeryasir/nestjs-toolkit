# Stripe env schema examples

Copy either Zod or Joi example into your Nest app.

```ts
const env = parseStripeEnv(process.env);
```

Then pass into `StripeModule`:

```ts
useFactory: () => ({
  apiKey: env.STRIPE_SECRET_KEY,
  webhookSecret: env.STRIPE_WEBHOOK_SECRET,
})
```

Install one validator in your app:

```sh
npm install zod
# or
npm install joi
```
