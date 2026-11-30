import Joi from 'joi';

export const stripeEnvSchema = Joi.object({
  STRIPE_SECRET_KEY: Joi.string()
    .pattern(/^(sk|rk)_(test|live)_/)
    .required(),
  STRIPE_WEBHOOK_SECRET: Joi.string().pattern(/^whsec_/).required(),
  NODE_ENV: Joi.string().valid('development', 'test', 'production').optional(),
}).unknown(true);

export function parseStripeEnv(env: NodeJS.ProcessEnv = process.env) {
  const { value, error } = stripeEnvSchema.validate(env, {
    abortEarly: false,
    stripUnknown: false,
  });
  if (error) {
    throw error;
  }
  return value as {
    STRIPE_SECRET_KEY: string;
    STRIPE_WEBHOOK_SECRET: string;
    NODE_ENV?: string;
  };
}
