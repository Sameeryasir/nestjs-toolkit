import Stripe from 'stripe';

export interface CreateSignedWebhookEventInput {
  type?: string;
  id?: string;
  object?: Record<string, unknown>;
  payload?: string | Record<string, unknown>;
  secret?: string;
  apiKey?: string;
}

export interface CreateSignedWebhookEventResult {
  payload: string;
  signature: string;
  secret: string;
  eventId: string;
  type: string;
}

export function createSignedWebhookEvent(
  input: CreateSignedWebhookEventInput = {},
): CreateSignedWebhookEventResult {
  const secret = input.secret ?? 'whsec_test_nestjs_stripe_kit';
  const apiKey = input.apiKey ?? 'sk_test_nestjs_stripe_kit';
  const type = input.type ?? 'payment_intent.succeeded';
  const eventId = input.id ?? `evt_test_${Date.now()}`;

  const payload =
    typeof input.payload === 'string'
      ? input.payload
      : JSON.stringify(
          input.payload ?? {
            id: eventId,
            object: 'event',
            type,
            data: {
              object: input.object ?? {
                id: 'pi_test_nestjs_stripe',
                object: 'payment_intent',
                amount: 2000,
                currency: 'usd',
                status: 'succeeded',
              },
            },
          },
        );

  const stripe = new Stripe(apiKey);
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret,
  });

  return {
    payload,
    signature,
    secret,
    eventId,
    type,
  };
}
