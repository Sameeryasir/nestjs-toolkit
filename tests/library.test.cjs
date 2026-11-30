require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Injectable } = require('@nestjs/common');
const { Test } = require('@nestjs/testing');
const {
  StripeModule,
  STRIPE_CLIENT,
  StripePaymentService,
  StripeWebhookService,
  StripeCustomerService,
  StripeSubscriptionService,
  StripeCheckoutService,
  StripePaymentMethodService,
  StripeBillingPortalService,
  StripeInvoiceService,
  StripeConnectService,
  StripeSetupIntentService,
  StripeHealthService,
  StripeHealthController,
  StripeCheckoutRecipeService,
  StripeEventDispatcher,
  OnStripeEvent,
  StripeWebhookController,
  DEFAULT_WEBHOOK_PATH,
  DEFAULT_HEALTH_PATH,
  InMemoryStripeWebhookDedupe,
  RedisStripeWebhookDedupe,
  PrismaStripeWebhookDedupe,
  TypeOrmStripeWebhookDedupe,
  stripeRequestOptions,
  forConnectedAccount,
  destinationChargeParams,
  mapStripeStatus,
  toStripeErrorBody,
  rethrowAsNestException,
  getEventObject,
  asTypedStripeEvent,
  isStripeEventType,
  validateStripeModuleOptions,
  redactStripeValue,
  STRIPE_KIT_USER_ID_METADATA_KEY,
  buildStripeIdempotencyKey,
  withStripeIdempotencyKey,
  StripeRawBodyGuard,
  createCheckoutCompletedHandler,
  createSignedWebhookEvent,
  assertPaymentIntentEvent,
  assertStripeEventObject,
  StripeDefaultsService,
  toSafeStripeResponse,
  withStripeRetry,
  isOnboardingComplete,
  getConnectOnboardingStatus,
} = require('../dist');
const Stripe = require('stripe');
const { PATH_METADATA } = require('@nestjs/common/constants');

const apiKey = 'sk_test_placeholder';
const webhookSecret = 'whsec_example_test';

test('sync and async registration', async () => {
  for (const registration of [
    StripeModule.forRoot({ apiKey }),
    StripeModule.forRootAsync({ useFactory: async () => ({ apiKey }) }),
  ]) {
    const module = await Test.createTestingModule({ imports: [registration] }).compile();
    try {
      assert.ok(module.get(STRIPE_CLIENT));
      assert.ok(module.get(StripePaymentService));
      assert.ok(module.get(StripeEventDispatcher));
      assert.ok(module.get(StripePaymentMethodService));
      assert.ok(module.get(StripeBillingPortalService));
      assert.ok(module.get(StripeInvoiceService));
      assert.ok(module.get(StripeConnectService));
      assert.ok(module.get(StripeSetupIntentService));
      assert.ok(module.get(StripeCheckoutRecipeService));
    } finally {
      await module.close();
    }
  }
});

test('reject missing key', async () => {
  await assert.rejects(
    Test.createTestingModule({ imports: [StripeModule.forRoot({ apiKey: '' })] }).compile(),
    /Stripe API key is required/,
  );
});

test('config validation fails fast on bad keys and webhook misconfig', async () => {
  assert.throws(
    () => validateStripeModuleOptions({ apiKey: 'not-a-stripe-key' }),
    /looks invalid/,
  );
  assert.throws(
    () =>
      validateStripeModuleOptions({
        apiKey,
        webhook: { enabled: true },
      }),
    /webhook.enabled requires webhookSecret/,
  );
  validateStripeModuleOptions({
    apiKey,
    webhook: { enabled: true },
    webhookSecrets: ['whsec_rotated'],
  });
  assert.throws(
    () =>
      validateStripeModuleOptions({
        apiKey,
        webhookSecret: 'bad_secret',
      }),
    /webhook secret looks invalid/,
  );
  await assert.rejects(
    Test.createTestingModule({
      imports: [StripeModule.forRoot({ apiKey: 'pk_test_wrong' })],
    }).compile(),
    /looks invalid/,
  );
});

test('webhook verification accepts signed payload and rejects invalid signature', async () => {
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey, webhookSecret })],
  }).compile();
  try {
    const payload = JSON.stringify({
      id: 'evt_example',
      type: 'payment_intent.succeeded',
      object: 'event',
    });
    const signature = module
      .get(STRIPE_CLIENT)
      .webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
    const service = module.get(StripeWebhookService);
    assert.equal(service.verify(Buffer.from(payload), signature).id, 'evt_example');
    assert.throws(
      () => service.verify(Buffer.from(payload + ' '), signature),
      /Invalid Stripe webhook signature/,
    );
    assert.throws(() => service.verify(payload, ''), /Missing stripe-signature/);
  } finally {
    await module.close();
  }
});

test('webhook verification supports rotated webhookSecrets', async () => {
  const oldSecret = 'whsec_old_secret';
  const newSecret = 'whsec_new_secret';
  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        webhookSecret: newSecret,
        webhookSecrets: [oldSecret],
      }),
    ],
  }).compile();
  try {
    const payload = JSON.stringify({
      id: 'evt_rotated',
      type: 'payment_intent.succeeded',
      object: 'event',
    });
    const signature = module
      .get(STRIPE_CLIENT)
      .webhooks.generateTestHeaderString({ payload, secret: oldSecret });
    const event = module.get(StripeWebhookService).verify(Buffer.from(payload), signature);
    assert.equal(event.id, 'evt_rotated');
  } finally {
    await module.close();
  }
});

test('service wrappers forward parameters and request options', async () => {
  const calls = [];
  const create = (...args) => {
    calls.push(args);
    return Promise.resolve({ id: 'example' });
  };
  const mock = {
    paymentIntents: { create },
    customers: { create },
    subscriptions: { create },
    checkout: { sessions: { create } },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const options = { idempotencyKey: 'order-123' };
    for (const [service, method, params] of [
      [StripePaymentService, 'createPaymentIntent', { amount: 500, currency: 'usd' }],
      [StripeCustomerService, 'create', { email: 'example@example.com' }],
      [StripeSubscriptionService, 'create', { customer: 'cus_example' }],
      [StripeCheckoutService, 'create', { mode: 'payment' }],
    ]) {
      assert.equal((await module.get(service)[method](params, options)).id, 'example');
      assert.deepEqual(calls.at(-1), [params, options]);
    }
  } finally {
    await module.close();
  }
});

test('PaymentIntent confirm and capture wrappers', async () => {
  const calls = [];
  const mock = {
    paymentIntents: {
      create: (...args) => {
        calls.push(['create', ...args]);
        return Promise.resolve({ id: 'pi_auth' });
      },
      confirm: (...args) => {
        calls.push(['confirm', ...args]);
        return Promise.resolve({ id: 'pi_1', status: 'succeeded' });
      },
      capture: (...args) => {
        calls.push(['capture', ...args]);
        return Promise.resolve({ id: 'pi_1', status: 'succeeded' });
      },
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const payments = module.get(StripePaymentService);
    await payments.confirmPaymentIntent('pi_1', { payment_method: 'pm_card' });
    assert.equal(calls.at(-1)[0], 'confirm');
    assert.equal(calls.at(-1)[1], 'pi_1');

    await payments.authorizeOrder({ orderId: 'ord_auth', amount: 2500 });
    assert.equal(calls.at(-1)[0], 'create');
    assert.equal(calls.at(-1)[1].capture_method, 'manual');
    assert.equal(calls.at(-1)[2].idempotencyKey, 'authorize-order-ord_auth');

    await payments.captureOrder('pi_auth', { amountToCapture: 2000 });
    assert.equal(calls.at(-1)[0], 'capture');
    assert.deepEqual(calls.at(-1)[2], { amount_to_capture: 2000 });
    assert.equal(calls.at(-1)[3].idempotencyKey, 'capture-pi_auth');
  } finally {
    await module.close();
  }
});

test('refundPayment helper refunds by paymentIntentId', async () => {
  const calls = [];
  const mock = {
    refunds: {
      create: (...args) => {
        calls.push(args);
        return Promise.resolve({ id: 're_1', status: 'succeeded' });
      },
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const payments = module.get(StripePaymentService);
    await payments.refundPayment('pi_123');
    assert.equal(calls[0][0].payment_intent, 'pi_123');
    assert.equal(calls[0][1].idempotencyKey, 'refund-pi_123-full');

    await payments.refundPayment('pi_123', {
      amount: 500,
      reason: 'requested_by_customer',
    });
    assert.equal(calls[1][0].amount, 500);
    assert.equal(calls[1][0].reason, 'requested_by_customer');
    assert.equal(calls[1][1].idempotencyKey, 'refund-pi_123-500');
  } finally {
    await module.close();
  }
});

test('high-level helpers reduce boilerplate with idempotency defaults', async () => {
  const calls = [];
  const mock = {
    paymentIntents: {
      create: (...args) => {
        calls.push(['pi', ...args]);
        return Promise.resolve({ id: 'pi_1' });
      },
    },
    checkout: {
      sessions: {
        create: (...args) => {
          calls.push(['cs', ...args]);
          return Promise.resolve({ id: 'cs_1' });
        },
      },
    },
    subscriptions: {
      create: (...args) => {
        calls.push(['sub', ...args]);
        return Promise.resolve({ id: 'sub_1' });
      },
      update: (...args) => {
        calls.push(['sub_upd', ...args]);
        return Promise.resolve({ id: 'sub_1', cancel_at_period_end: true });
      },
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    await module.get(StripePaymentService).chargeOrder({ orderId: 'ord_1', amount: 2000 });
    assert.equal(calls.at(-1)[0], 'pi');
    assert.equal(calls.at(-1)[1].metadata.orderId, 'ord_1');
    assert.equal(calls.at(-1)[2].idempotencyKey, 'charge-order-ord_1');

    await module.get(StripeCheckoutService).createOneTimePayment({
      orderId: 'ord_2',
      amount: 1500,
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
    });
    assert.equal(calls.at(-1)[0], 'cs');
    assert.equal(calls.at(-1)[2].idempotencyKey, 'checkout-order-ord_2');

    await module.get(StripeSubscriptionService).startPlan({
      customerId: 'cus_1',
      priceId: 'price_1',
    });
    assert.equal(calls.at(-1)[0], 'sub');
    assert.equal(calls.at(-1)[2].idempotencyKey, 'start-plan-cus_1-price_1');

    await module.get(StripeSubscriptionService).cancelAtPeriodEnd('sub_1');
    assert.equal(calls.at(-1)[0], 'sub_upd');
    assert.deepEqual(calls.at(-1)[2], { cancel_at_period_end: true });
  } finally {
    await module.close();
  }
});

test('@OnStripeEvent handlers are discovered and dispatched', async () => {
  const seen = [];

  class BillingHandlers {
    onPaid(event) {
      seen.push(event.id);
    }
  }
  Injectable()(BillingHandlers);
  OnStripeEvent('payment_intent.succeeded')(
    BillingHandlers.prototype,
    'onPaid',
    Object.getOwnPropertyDescriptor(BillingHandlers.prototype, 'onPaid'),
  );

  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey, webhookSecret })],
    providers: [BillingHandlers],
  }).compile();

  try {
    await module.init();
    const dispatcher = module.get(StripeEventDispatcher);
    assert.equal(dispatcher.listenerCount('payment_intent.succeeded'), 1);
    await dispatcher.dispatch({
      id: 'evt_paid',
      type: 'payment_intent.succeeded',
      object: 'event',
    });
    assert.deepEqual(seen, ['evt_paid']);
  } finally {
    await module.close();
  }
});

test('auto webhook controller registers with configurable path', async () => {
  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        webhookSecret,
        webhook: { enabled: true, path: 'billing/stripe' },
      }),
    ],
  }).compile();
  try {
    assert.equal(Reflect.getMetadata(PATH_METADATA, StripeWebhookController), 'billing/stripe');
    const controller = module.get(StripeWebhookController);
    const payload = JSON.stringify({
      id: 'evt_auto',
      type: 'checkout.session.completed',
      object: 'event',
    });
    const signature = module
      .get(STRIPE_CLIENT)
      .webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
    const result = await controller.handle({ rawBody: Buffer.from(payload) }, signature);
    assert.deepEqual(result, { received: true, eventId: 'evt_auto', duplicate: false });
  } finally {
    await module.close();
  }
});

test('default webhook path used when enabled without custom path', async () => {
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey, webhookSecret, webhook: { enabled: true } })],
  }).compile();
  try {
    assert.equal(Reflect.getMetadata(PATH_METADATA, StripeWebhookController), DEFAULT_WEBHOOK_PATH);
  } finally {
    await module.close();
  }
});

test('webhook dedupe skips duplicate Stripe events', async () => {
  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        webhookSecret,
        webhook: { enabled: true },
        webhookDedupe: { useClass: InMemoryStripeWebhookDedupe },
      }),
    ],
  }).compile();
  try {
    const controller = module.get(StripeWebhookController);
    const payload = JSON.stringify({
      id: 'evt_dup',
      type: 'payment_intent.succeeded',
      object: 'event',
    });
    const signature = module
      .get(STRIPE_CLIENT)
      .webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
    const first = await controller.handle({ rawBody: Buffer.from(payload) }, signature);
    const second = await controller.handle({ rawBody: Buffer.from(payload) }, signature);
    assert.deepEqual(first, { received: true, eventId: 'evt_dup', duplicate: false });
    assert.deepEqual(second, { received: true, eventId: 'evt_dup', duplicate: true });
  } finally {
    await module.close();
  }
});

test('module defaults apply currency and statement descriptor', async () => {
  const calls = [];
  const mock = {
    paymentIntents: {
      create: (...args) => {
        calls.push(args);
        return Promise.resolve({ id: 'pi_defaults' });
      },
    },
  };
  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        defaults: {
          currency: 'eur',
          statementDescriptorSuffix: 'SHOP',
        },
      }),
    ],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    assert.equal(module.get(StripeDefaultsService).currency(), 'eur');
    await module.get(StripePaymentService).chargeOrder({ orderId: 'ord_eu', amount: 999 });
    assert.equal(calls[0][0].currency, 'eur');
    assert.equal(calls[0][0].statement_descriptor_suffix, 'SHOP');
  } finally {
    await module.close();
  }
});

test('safe response mapper omits client_secret and secrets', () => {
  const safe = toSafeStripeResponse({
    id: 'pi_1',
    client_secret: 'pi_1_secret_xxx',
    nested: { webhookSecret: 'whsec_abc', amount: 10 },
    apiKey: 'sk_test_abc',
  });
  assert.deepEqual(safe, {
    id: 'pi_1',
    nested: { amount: 10 },
  });
});

test('withStripeRetry retries transient failures then succeeds', async () => {
  let attempts = 0;
  const result = await withStripeRetry(
    async () => {
      attempts += 1;
      if (attempts < 3) {
        const error = new (require('stripe').errors.StripeConnectionError)({
          message: 'network',
        });
        throw error;
      }
      return 'ok';
    },
    { retries: 3, minDelayMs: 1, maxDelayMs: 5 },
  );
  assert.equal(result, 'ok');
  assert.equal(attempts, 3);
});

test('Connect onboarding status helper', () => {
  assert.equal(
    isOnboardingComplete({
      details_submitted: true,
      charges_enabled: true,
      payouts_enabled: true,
      requirements: { currently_due: [] },
    }),
    true,
  );
  const status = getConnectOnboardingStatus({
    details_submitted: true,
    charges_enabled: false,
    payouts_enabled: false,
    requirements: { currently_due: ['external_account'], disabled_reason: 'requirements.past_due' },
  });
  assert.equal(status.complete, false);
  assert.deepEqual(status.currentlyDue, ['external_account']);
});

test('createSignedWebhookEvent and typed payload guards', () => {
  const signed = createSignedWebhookEvent({
    type: 'payment_intent.succeeded',
    object: {
      id: 'pi_guard',
      object: 'payment_intent',
      amount: 1500,
      currency: 'usd',
      status: 'succeeded',
    },
  });
  assert.ok(signed.payload.includes('pi_guard'));
  assert.ok(signed.signature.includes('t='));

  const event = JSON.parse(signed.payload);
  const paymentIntent = assertPaymentIntentEvent(event);
  assert.equal(paymentIntent.id, 'pi_guard');
  assert.throws(
    () => assertStripeEventObject(event, 'checkout.session'),
    /Expected Stripe event object/,
  );
});

test('buildStripeIdempotencyKey and context-aware chargeOrder', async () => {
  assert.equal(buildStripeIdempotencyKey('order-:id', { id: 'abc' }), 'order-abc');
  assert.throws(() => buildStripeIdempotencyKey('order-:id', {}), /Missing idempotency value/);

  const calls = [];
  const mock = {
    paymentIntents: {
      create: (...args) => {
        calls.push(args);
        return Promise.resolve({ id: 'pi_ctx' });
      },
    },
    customers: {
      search: async () => ({ data: [] }),
      create: async (params) => ({
        id: 'cus_1',
        object: 'customer',
        email: params.email,
        metadata: params.metadata,
      }),
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const payments = module.get(StripePaymentService);
    await withStripeIdempotencyKey('from-decorator-key', async () => {
      await payments.chargeOrder({ orderId: 'ignored-for-key', amount: 1000 });
    });
    assert.equal(calls[0][1].idempotencyKey, 'from-decorator-key');

    const paid = await payments.payForUser({
      userId: 'u1',
      email: 'a@b.com',
      amount: 2500,
      orderId: 'ord_pay',
    });
    assert.equal(paid.customer.id, 'cus_1');
    assert.equal(paid.customerCreated, true);
    assert.equal(paid.paymentIntent.id, 'pi_ctx');
    assert.equal(calls.at(-1)[0].customer, 'cus_1');
  } finally {
    await module.close();
  }
});

test('durable dedupe adapters work with redis/prisma/typeorm-like clients', async () => {
  const redisStore = new Map();
  const redis = new RedisStripeWebhookDedupe({
    get: async (key) => redisStore.get(key) ?? null,
    set: async (key, value, _mode, _ttl) => {
      redisStore.set(key, value);
    },
  });
  assert.equal(await redis.isProcessed('evt_1'), false);
  await redis.markProcessed('evt_1');
  assert.equal(await redis.isProcessed('evt_1'), true);

  const prismaRows = new Map();
  const prisma = new PrismaStripeWebhookDedupe({
    stripeWebhookEvent: {
      findUnique: async ({ where }) => prismaRows.get(where.eventId) ?? null,
      create: async ({ data }) => {
        prismaRows.set(data.eventId, data);
        return data;
      },
    },
  });
  assert.equal(await prisma.isProcessed('evt_2'), false);
  await prisma.markProcessed('evt_2', 'payment_intent.succeeded');
  assert.equal(await prisma.isProcessed('evt_2'), true);

  const typeormRows = new Map();
  const typeorm = new TypeOrmStripeWebhookDedupe({
    findOneBy: async ({ eventId }) => typeormRows.get(eventId) ?? null,
    save: async (entity) => {
      typeormRows.set(entity.eventId, entity);
      return entity;
    },
  });
  assert.equal(await typeorm.isProcessed('evt_3'), false);
  await typeorm.markProcessed('evt_3');
  assert.equal(await typeorm.isProcessed('evt_3'), true);
});

test('StripeRawBodyGuard fails when rawBody missing', () => {
  const guard = new StripeRawBodyGuard();
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  assert.throws(
    () =>
      guard.canActivate({
        switchToHttp: () => ({ getRequest: () => ({}) }),
      }),
    /rawBody is missing/,
  );
  assert.equal(
    guard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({ rawBody: Buffer.from('{"id":"evt"}') }),
      }),
    }),
    true,
  );
  process.env.NODE_ENV = prev;
});

test('checkout recipe creates customer+session and handler template', async () => {
  const mock = {
    customers: {
      search: async () => ({ data: [] }),
      create: async (params) => ({
        id: 'cus_recipe',
        object: 'customer',
        email: params.email,
        metadata: params.metadata,
      }),
    },
    checkout: {
      sessions: {
        create: async (params) => ({
          id: 'cs_recipe',
          object: 'checkout.session',
          ...params,
        }),
      },
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const recipe = module.get(StripeCheckoutRecipeService);
    const result = await recipe.startCheckout({
      orderId: 'ord_1',
      amount: 3000,
      email: 'c@d.com',
      userId: 'user_1',
      successUrl: 'https://example.com/ok',
      cancelUrl: 'https://example.com/cancel',
    });
    assert.equal(result.customer.id, 'cus_recipe');
    assert.equal(result.session.id, 'cs_recipe');
    assert.equal(typeof createCheckoutCompletedHandler, 'function');
    const Handler = createCheckoutCompletedHandler(async () => 'ok');
    assert.ok(Handler);
  } finally {
    await module.close();
  }
});

test('typed webhook helpers narrow event.data.object', () => {
  const event = {
    id: 'evt_1',
    object: 'event',
    type: 'payment_intent.succeeded',
    data: { object: { id: 'pi_1', object: 'payment_intent', amount: 2000 } },
  };
  assert.equal(isStripeEventType(event, 'payment_intent.succeeded'), true);
  const typed = asTypedStripeEvent(event, 'payment_intent.succeeded');
  assert.equal(getEventObject(typed).id, 'pi_1');
  assert.throws(() => asTypedStripeEvent(event, 'invoice.paid'), /Expected Stripe event type/);
});

test('health check reports Stripe key probe status', async () => {
  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        healthCheck: { enabled: true, path: 'ops/stripe' },
      }),
    ],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue({
      balance: {
        retrieve: async () => ({ object: 'balance' }),
      },
    })
    .compile();
  try {
    assert.equal(Reflect.getMetadata(PATH_METADATA, StripeHealthController), 'ops/stripe');
    const health = module.get(StripeHealthService);
    const result = await health.check();
    assert.equal(result.status, 'up');
    assert.equal((await module.get(StripeHealthController).check()).status, 'up');
  } finally {
    await module.close();
  }
});

test('safe redact hides secrets from logs', () => {
  assert.equal(redactStripeValue('sk_test_abc'), '[Redacted]');
  assert.deepEqual(
    redactStripeValue({ client_secret: 'secret_value', amount: 10 }),
    { client_secret: '[Redacted]', amount: 10 },
  );
  assert.equal(DEFAULT_HEALTH_PATH, 'stripe/health');
});

test('stripeRequestOptions builds idempotency and connected-account options', () => {
  assert.deepEqual(
    stripeRequestOptions({
      idempotencyKey: 'order-1',
      stripeAccount: 'acct_123',
      maxNetworkRetries: 2,
    }),
    {
      idempotencyKey: 'order-1',
      stripeAccount: 'acct_123',
      maxNetworkRetries: 2,
    },
  );
  assert.deepEqual(stripeRequestOptions({ idempotency: 'alias-key' }), {
    idempotencyKey: 'alias-key',
  });
  assert.deepEqual(forConnectedAccount('acct_123', { idempotencyKey: 'k1' }), {
    stripeAccount: 'acct_123',
    idempotencyKey: 'k1',
  });
  assert.throws(() => forConnectedAccount(''), /Connected account id/);
  assert.equal(
    destinationChargeParams({
      amount: 2000,
      connectedAccountId: 'acct_123',
      applicationFeeAmount: 200,
    }).transfer_data.destination,
    'acct_123',
  );
});

test('Stripe Connect service supports onboarding and connected charges', async () => {
  const calls = [];
  const mock = {
    accounts: {
      create: (...args) => {
        calls.push(['acct_create', ...args]);
        return Promise.resolve({ id: 'acct_1' });
      },
      createLoginLink: (...args) => {
        calls.push(['login', ...args]);
        return Promise.resolve({ url: 'https://connect.stripe.com/login' });
      },
    },
    accountLinks: {
      create: (...args) => {
        calls.push(['link', ...args]);
        return Promise.resolve({ url: 'https://connect.stripe.com/setup' });
      },
    },
    paymentIntents: {
      create: (...args) => {
        calls.push(['pi', ...args]);
        return Promise.resolve({ id: 'pi_1' });
      },
    },
    transfers: {
      create: (...args) => {
        calls.push(['transfer', ...args]);
        return Promise.resolve({ id: 'tr_1' });
      },
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const connect = module.get(StripeConnectService);
    assert.deepEqual(connect.accountOptions('acct_9', { idempotencyKey: 'x' }), {
      stripeAccount: 'acct_9',
      idempotencyKey: 'x',
    });
    await connect.createAccount({ type: 'express' });
    await connect.createOnboardingLink({
      accountId: 'acct_1',
      refreshUrl: 'https://example.com/reauth',
      returnUrl: 'https://example.com/done',
    });
    await connect.createDestinationPaymentIntent({
      orderId: 'ord_1',
      amount: 2000,
      connectedAccountId: 'acct_1',
      applicationFeeAmount: 200,
    });
    await connect.createDirectPaymentIntent(
      'acct_1',
      { amount: 1500, currency: 'usd' },
      { idempotencyKey: 'direct-1' },
    );
    assert.equal(calls[0][0], 'acct_create');
    assert.equal(calls[1][0], 'link');
    assert.equal(calls[2][0], 'pi');
    assert.equal(calls[2][1].transfer_data.destination, 'acct_1');
    assert.equal(calls[2][2].idempotencyKey, 'connect-dest-ord_1');
    assert.equal(calls[3][0], 'pi');
    assert.equal(calls[3][2].stripeAccount, 'acct_1');
  } finally {
    await module.close();
  }
});

test('Stripe error mapping returns consistent HTTP bodies', () => {
  const card = new Stripe.errors.StripeCardError({
    message: 'Your card was declined.',
    code: 'card_declined',
    decline_code: 'generic_decline',
    type: 'card_error',
  });
  assert.equal(mapStripeStatus(card), 402);
  const body = toStripeErrorBody(card);
  assert.equal(body.statusCode, 402);
  assert.equal(body.code, 'card_declined');
  assert.equal(body.declineCode, 'generic_decline');

  const invalid = new Stripe.errors.StripeInvalidRequestError({
    message: 'No such customer',
    type: 'invalid_request_error',
    code: 'resource_missing',
    param: 'customer',
  });
  assert.equal(mapStripeStatus(invalid), 400);
  assert.equal(toStripeErrorBody(invalid).param, 'customer');

  assert.throws(
    () => rethrowAsNestException(card),
    (err) => err?.getStatus?.() === 402,
  );
});

test('dispatcher logs and rethrows handler failures without swallowing', async () => {
  const dispatcher = new (require('../dist').StripeEventDispatcher)();
  dispatcher.register('payment_intent.succeeded', async () => {
    throw new Error('handler boom');
  });
  await assert.rejects(
    dispatcher.dispatch({
      id: 'evt_fail',
      type: 'payment_intent.succeeded',
      object: 'event',
    }),
    /handler boom/,
  );
});

test('SetupIntent saveCardForLater creates off-session card setup', async () => {
  const calls = [];
  const mock = {
    setupIntents: {
      create: (...args) => {
        calls.push(args);
        return Promise.resolve({ id: 'seti_1', client_secret: 'seti_secret' });
      },
      confirm: (...args) => {
        calls.push(['confirm', ...args]);
        return Promise.resolve({ id: 'seti_1', status: 'succeeded' });
      },
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const setupIntents = module.get(StripeSetupIntentService);
    const created = await setupIntents.saveCardForLater({ customerId: 'cus_1' });
    assert.equal(created.id, 'seti_1');
    assert.equal(calls[0][0].customer, 'cus_1');
    assert.equal(calls[0][0].usage, 'off_session');
    assert.deepEqual(calls[0][0].payment_method_types, ['card']);
    assert.equal(calls[0][1].idempotencyKey, 'setup-card-cus_1');

    await setupIntents.confirm('seti_1', { payment_method: 'pm_card' });
    assert.equal(calls.at(-1)[0], 'confirm');
  } finally {
    await module.close();
  }
});

test('customer findOrCreate syncs by userId/email and creates when missing', async () => {
  const calls = [];
  let created = null;
  const mock = {
    customers: {
      search: async (params) => {
        calls.push(['search', params.query]);
        if (params.query.includes(`metadata['${STRIPE_KIT_USER_ID_METADATA_KEY}']:'user_existing'`)) {
          return {
            data: [
              {
                id: 'cus_existing',
                object: 'customer',
                email: 'old@example.com',
                metadata: { [STRIPE_KIT_USER_ID_METADATA_KEY]: 'user_existing' },
              },
            ],
          };
        }
        return { data: [] };
      },
      create: async (params, options) => {
        calls.push(['create', params, options]);
        created = {
          id: 'cus_new',
          object: 'customer',
          email: params.email,
          metadata: params.metadata,
        };
        return created;
      },
      update: async (id, params) => {
        calls.push(['update', id, params]);
        return {
          id,
          object: 'customer',
          email: params.email ?? 'old@example.com',
          name: params.name,
          metadata:
            params.metadata ?? { [STRIPE_KIT_USER_ID_METADATA_KEY]: 'user_existing' },
        };
      },
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const customers = module.get(StripeCustomerService);

    const createdResult = await customers.findOrCreate({
      email: 'new@example.com',
      userId: 'user_new',
      name: 'New User',
    });
    assert.equal(createdResult.created, true);
    assert.equal(createdResult.customer.id, 'cus_new');
    assert.equal(calls.at(-1)[0], 'create');
    assert.equal(
      calls.at(-1)[1].metadata[STRIPE_KIT_USER_ID_METADATA_KEY],
      'user_new',
    );
    assert.equal(
      calls.at(-1)[2].idempotencyKey,
      'nestjs-stripe-customer-user-user_new',
    );
    assert.equal(
      calls.some((c) => c[0] === 'search' && String(c[1]).includes("metadata['userId']")),
      false,
    );

    const existingResult = await customers.sync({
      email: 'new@example.com',
      userId: 'user_existing',
      name: 'Updated',
    });
    assert.equal(existingResult.created, false);
    assert.equal(existingResult.customer.id, 'cus_existing');
    assert.equal(calls.some((c) => c[0] === 'update'), true);

    await assert.rejects(
      () => customers.findOrCreate({}),
      /email or userId/,
    );
  } finally {
    await module.close();
  }
});

test('toolkit services expose payment methods, portal, invoices, and customer search', async () => {
  const calls = [];
  const track =
    (name) =>
    (...args) => {
      calls.push([name, ...args]);
      return Promise.resolve({ id: name });
    };
  const mock = {
    paymentMethods: {
      attach: track('pm_attach'),
      list: track('pm_list'),
    },
    billingPortal: {
      sessions: { create: track('portal') },
    },
    invoices: {
      retrieve: track('inv_get'),
      list: track('inv_list'),
    },
    customers: {
      search: track('cus_search'),
    },
  };
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();
  try {
    const opts = stripeRequestOptions({ stripeAccount: 'acct_1', idempotencyKey: 'k1' });
    await module.get(StripePaymentMethodService).attach('pm_1', { customer: 'cus_1' }, opts);
    await module.get(StripeBillingPortalService).openCustomerPortal({
      customerId: 'cus_1',
      returnUrl: 'https://example.com/account',
    });
    await module.get(StripeInvoiceService).retrieve('in_1');
    await module.get(StripeCustomerService).search({ query: "email:'a@b.com'" });
    assert.equal(calls[0][0], 'pm_attach');
    assert.equal(calls[1][0], 'portal');
    assert.equal(calls[2][0], 'inv_get');
    assert.equal(calls[3][0], 'cus_search');
  } finally {
    await module.close();
  }
});
