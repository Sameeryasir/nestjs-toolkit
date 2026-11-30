require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Injectable } = require('@nestjs/common');
const { Test } = require('@nestjs/testing');
const {
  StripeModule,
  STRIPE_CLIENT,
  StripeTenantManager,
  StripeReconciliationService,
  StripeObservabilityService,
  StripeEventDispatcher,
  InMemoryStripeObservability,
  InMemoryStripeWebhookEventStore,
  StripeWebhookController,
  runWithStripeTenant,
  getStripeTenantId,
  OnPaymentSucceeded,
  OnCheckoutCompleted,
  OnSubscriptionCanceled,
} = require('../dist');

const apiKey = 'sk_test_placeholder';
const webhookSecret = 'whsec_example_test';

test('trusted tenant context stores tenant id', async () => {
  assert.equal(getStripeTenantId(), undefined);
  const value = await runWithStripeTenant('tenant_a', async () => {
    assert.equal(getStripeTenantId(), 'tenant_a');
    return 'ok';
  });
  assert.equal(value, 'ok');
  assert.equal(getStripeTenantId(), undefined);
});

test('StripeTenantManager resolves cached tenant clients from trusted provider', async () => {
  const provider = {
    getCredentials(tenantId) {
      return {
        tenantId,
        apiKey: 'sk_test_tenant_key_1234567890',
        stripeAccount: 'acct_tenant',
      };
    },
  };

  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        multiTenant: { provider: { useValue: provider }, cacheTtlMs: 60_000 },
      }),
    ],
  }).compile();

  try {
    const manager = module.get(StripeTenantManager);
    const first = await manager.forTenant('tenant_1');
    const second = await manager.forTenant('tenant_1');
    assert.equal(first.tenantId, 'tenant_1');
    assert.equal(first.credentials.stripeAccount, 'acct_tenant');
    assert.equal(first.requestOptions().stripeAccount, 'acct_tenant');
    assert.equal(first.stripe, second.stripe);
    assert.deepEqual(manager.cachedTenantIds(), ['tenant_1']);

    await assert.rejects(() => manager.forTenant(''), /trusted application context/);
  } finally {
    await module.close();
  }
});

test('reconciliation dry-run detects paid Stripe / unpaid local mismatch', async () => {
  const adapter = {
    findLocalPayment(paymentIntentId) {
      return {
        paymentIntentId,
        status: 'unpaid',
        amount: 2000,
        currency: 'usd',
      };
    },
    applyCorrection() {
      throw new Error('should not correct in dry-run');
    },
  };

  const mock = {
    paymentIntents: {
      retrieve: async (id) => ({
        id,
        object: 'payment_intent',
        status: 'succeeded',
        amount: 2000,
        currency: 'usd',
        amount_received: 2000,
      }),
    },
  };

  const observability = new InMemoryStripeObservability();
  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        reconciliation: { adapter: { useValue: adapter }, dryRun: true },
        observability: { useValue: observability },
      }),
    ],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();

  try {
    const report = await module.get(StripeReconciliationService).checkPayment('pi_1');
    assert.equal(report.dryRun, true);
    assert.equal(report.corrected, 0);
    assert.equal(report.discrepancies.length, 1);
    assert.equal(report.discrepancies[0].kind, 'payment_paid_locally_unpaid');
    assert.ok(observability.reconciliations.length >= 1);
  } finally {
    await module.close();
  }
});

test('lifecycle decorators map onto dispatcher event names', async () => {
  const seen = [];

  class BillingHandlers {
    onPaid(event) {
      seen.push(['paid', event.id]);
    }
    onCheckout(event) {
      seen.push(['checkout', event.id]);
    }
    onCanceled(event) {
      seen.push(['canceled', event.id]);
    }
  }
  Injectable()(BillingHandlers);
  OnPaymentSucceeded()(
    BillingHandlers.prototype,
    'onPaid',
    Object.getOwnPropertyDescriptor(BillingHandlers.prototype, 'onPaid'),
  );
  OnCheckoutCompleted()(
    BillingHandlers.prototype,
    'onCheckout',
    Object.getOwnPropertyDescriptor(BillingHandlers.prototype, 'onCheckout'),
  );
  OnSubscriptionCanceled()(
    BillingHandlers.prototype,
    'onCanceled',
    Object.getOwnPropertyDescriptor(BillingHandlers.prototype, 'onCanceled'),
  );

  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
    providers: [BillingHandlers],
  }).compile();

  try {
    await module.init();
    const dispatcher = module.get(StripeEventDispatcher);
    assert.equal(dispatcher.listenerCount('payment_intent.succeeded'), 1);
    assert.equal(dispatcher.listenerCount('checkout.session.completed'), 1);
    assert.equal(dispatcher.listenerCount('customer.subscription.deleted'), 1);

    await dispatcher.dispatch({
      id: 'evt_1',
      type: 'payment_intent.succeeded',
      object: 'event',
    });
    await dispatcher.dispatch({
      id: 'evt_2',
      type: 'checkout.session.completed',
      object: 'event',
    });
    assert.deepEqual(seen, [
      ['paid', 'evt_1'],
      ['checkout', 'evt_2'],
    ]);
  } finally {
    await module.close();
  }
});

test('webhook processor records observability metrics', async () => {
  const observability = new InMemoryStripeObservability();
  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        webhookSecret,
        webhook: { enabled: true },
        webhookEventStore: { useClass: InMemoryStripeWebhookEventStore },
        observability: { useValue: observability },
      }),
    ],
  }).compile();

  try {
    const controller = module.get(StripeWebhookController);
    const payload = JSON.stringify({
      id: 'evt_obs',
      type: 'payment_intent.succeeded',
      object: 'event',
      data: { object: { id: 'pi_obs' } },
    });
    const signature = module
      .get(STRIPE_CLIENT)
      .webhooks.generateTestHeaderString({ payload, secret: webhookSecret });

    await controller.handle({ rawBody: Buffer.from(payload) }, signature);
    await controller.handle({ rawBody: Buffer.from(payload) }, signature);

    assert.ok(module.get(StripeObservabilityService));
    assert.equal(observability.webhooks.length, 2);
    assert.equal(observability.webhooks[0].outcome, 'processed');
    assert.equal(observability.webhooks[1].outcome, 'duplicate');
  } finally {
    await module.close();
  }
});
