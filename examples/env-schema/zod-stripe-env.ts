import { z } from 'zod';

export const stripeEnvSchema = z.object({
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^(sk|rk)_(test|live)_/, 'STRIPE_SECRET_KEY must start with sk_test_/sk_live_/rk_...'),
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .regex(/^whsec_/, 'STRIPE_WEBHOOK_SECRET must start with whsec_'),
  NODE_ENV: z.enum(['development', 'test', 'production']).optional(),
});

export type StripeEnv = z.infer<typeof stripeEnvSchema>;

export function parseStripeEnv(env: NodeJS.ProcessEnv = process.env): StripeEnv {
  return stripeEnvSchema.parse(env);
}
