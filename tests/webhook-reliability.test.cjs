require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Injectable } = require('@nestjs/common');
const { Test } = require('@nestjs/testing');
const {
  StripeModule,
  STRIPE_CLIENT,
  STRIPE_WEBHOOK_EVENT_STORE,
  StripeWebhookController,
  StripeWebhookReplayService,
  StripeEventDispatcher,
  OnStripeEvent,
  InMemoryStripeWebhookEventStore,
  InMemoryStripeWebhookDedupe,
  StripeWebhookProcessingStatus,
} = require('../dist');

const apiKey = 'sk_test_placeholder';
const webhookSecret = 'whsec_example_test';

function signedPayload(module, event) {
  const payload = JSON.stringify(event);
  const signature = module
    .get(STRIPE_CLIENT)
    .webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
  return { payload, signature, rawBody: Buffer.from(payload) };
}

test('atomic store allows only one concurrent claim winner', async () => {
  const store = new InMemoryStripeWebhookEventStore();
  const input = { eventId: 'evt_race', eventType: 'payment_intent.succeeded' };
  const results = await Promise.all([
    store.claimEvent(input),
    store.claimEvent(input),
    store.claimEvent(input),
  ]);
  const claimed = results.filter((row) => row.outcome === 'claimed');
  const busy = results.filter((row) => row.outcome === 'busy');
  assert.equal(claimed.length, 1);
  assert.equal(busy.length, 2);
  assert.equal(claimed[0].claimToken.length > 0, true);
});

test('completed events short-circuit as duplicates', async () => {
  const store = new InMemoryStripeWebhookEventStore();
  const first = await store.claimEvent({
    eventId: 'evt_done',
    eventType: 'payment_intent.succeeded',
  });
  await store.completeEvent('evt_done', first.claimToken);
  const second = await store.claimEvent({
    eventId: 'evt_done',
    eventType: 'payment_intent.succeeded',
  });
  assert.equal(second.outcome, 'duplicate');
});

test('stale claim token cannot complete another worker claim', async () => {
  const store = new InMemoryStripeWebhookEventStore();
  const first = await store.claimEvent({
    eventId: 'evt_token',
    eventType: 'charge.succeeded',
  });
  await store.failEvent('evt_token', first.claimToken, 'crash', {
    retryable: true,
    retryDelayMs: 0,
  });
  const second = await store.claimEvent({
    eventId: 'evt_token',
    eventType: 'charge.succeeded',
  });
  assert.equal(second.outcome, 'claimed');
  await assert.rejects(
    () => store.completeEvent('evt_token', first.claimToken),
    /Invalid claim token/,
  );
  const completed = await store.completeEvent('evt_token', second.claimToken);
  assert.equal(completed.status, StripeWebhookProcessingStatus.COMPLETED);
});

test('lock expiry reclaim makes event retryable', async () => {
  const store = new InMemoryStripeWebhookEventStore();
  const claimed = await store.claimEvent(
    { eventId: 'evt_lock', eventType: 'invoice.paid' },
    { lockTimeoutMs: 1 },
  );
  assert.equal(claimed.outcome, 'claimed');
  await new Promise((resolve) => setTimeout(resolve, 5));
  const reclaimed = await store.reclaimExpired({ lockTimeoutMs: 0 });
  assert.equal(reclaimed.length, 1);
  const again = await store.claimEvent({
    eventId: 'evt_lock',
    eventType: 'invoice.paid',
  });
  assert.equal(again.outcome, 'claimed');
});

test('controller uses atomic event store for dedupe', async () => {
  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        webhookSecret,
        webhook: { enabled: true },
        webhookEventStore: { useClass: InMemoryStripeWebhookEventStore },
      }),
    ],
  }).compile();
  try {
    const controller = module.get(StripeWebhookController);
    const event = {
      id: 'evt_store_dup',
      type: 'payment_intent.succeeded',
      object: 'event',
      data: { object: { id: 'pi_1' } },
    };
    const signed = signedPayload(module, event);
    const first = await controller.handle({ rawBody: signed.rawBody }, signed.signature);
    const second = await controller.handle({ rawBody: signed.rawBody }, signed.signature);
    assert.equal(first.duplicate, false);
    assert.equal(second.duplicate, true);
  } finally {
    await module.close();
  }
});

test('legacy webhookDedupe still works through shim', async () => {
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
    const event = {
      id: 'evt_legacy_dup',
      type: 'payment_intent.succeeded',
      object: 'event',
      data: { object: { id: 'pi_1' } },
    };
    const signed = signedPayload(module, event);
    const first = await controller.handle({ rawBody: signed.rawBody }, signed.signature);
    const second = await controller.handle({ rawBody: signed.rawBody }, signed.signature);
    assert.equal(first.duplicate, false);
    assert.equal(second.duplicate, true);
    assert.ok(module.get(STRIPE_WEBHOOK_EVENT_STORE));
  } finally {
    await module.close();
  }
});

test('failed handler marks event failed and replay can retry', async () => {
  let attempts = 0;

  class FlakyHandler {
    onPaid() {
      attempts += 1;
      if (attempts === 1) throw new Error('boom');
    }
  }
  Injectable()(FlakyHandler);
  OnStripeEvent('payment_intent.succeeded')(
    FlakyHandler.prototype,
    'onPaid',
    Object.getOwnPropertyDescriptor(FlakyHandler.prototype, 'onPaid'),
  );

  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        webhookSecret,
        webhook: { enabled: true },
        webhookEventStore: { useClass: InMemoryStripeWebhookEventStore },
      }),
    ],
    providers: [FlakyHandler],
  }).compile();

  try {
    await module.init();
    const controller = module.get(StripeWebhookController);
    const replay = module.get(StripeWebhookReplayService);
    const store = module.get(STRIPE_WEBHOOK_EVENT_STORE);
    const event = {
      id: 'evt_replay',
      type: 'payment_intent.succeeded',
      object: 'event',
      data: { object: { id: 'pi_replay' } },
    };
    const signed = signedPayload(module, event);

    await assert.rejects(
      () => controller.handle({ rawBody: signed.rawBody }, signed.signature),
      /boom/,
    );

    const failed = await store.getEvent('evt_replay');
    assert.equal(failed.status, StripeWebhookProcessingStatus.FAILED);

    const result = await replay.replay('evt_replay');
    assert.equal(result.outcome, 'replayed');
    assert.equal(attempts, 2);
    const completed = await store.getEvent('evt_replay');
    assert.equal(completed.status, StripeWebhookProcessingStatus.COMPLETED);
  } finally {
    await module.close();
  }
});

test('after-claim ackMode returns before deferred handler finishes', async () => {
  let resolveHandler;
  const gate = new Promise((resolve) => {
    resolveHandler = resolve;
  });

  class SlowHandler {
    async onPaid() {
      await gate;
    }
  }
  Injectable()(SlowHandler);
  OnStripeEvent('payment_intent.succeeded')(
    SlowHandler.prototype,
    'onPaid',
    Object.getOwnPropertyDescriptor(SlowHandler.prototype, 'onPaid'),
  );

  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        webhookSecret,
        webhook: { enabled: true, ackMode: 'after-claim' },
        webhookEventStore: { useClass: InMemoryStripeWebhookEventStore },
      }),
    ],
    providers: [SlowHandler],
  }).compile();

  try {
    await module.init();
    const controller = module.get(StripeWebhookController);
    const store = module.get(STRIPE_WEBHOOK_EVENT_STORE);
    const event = {
      id: 'evt_deferred',
      type: 'payment_intent.succeeded',
      object: 'event',
      data: { object: { id: 'pi_deferred' } },
    };
    const signed = signedPayload(module, event);
    const response = await controller.handle({ rawBody: signed.rawBody }, signed.signature);
    assert.equal(response.deferred, true);
    assert.equal(response.duplicate, false);

    let record = await store.getEvent('evt_deferred');
    assert.equal(record.status, StripeWebhookProcessingStatus.PROCESSING);

    resolveHandler();
    await new Promise((resolve) => setTimeout(resolve, 20));
    record = await store.getEvent('evt_deferred');
    assert.equal(record.status, StripeWebhookProcessingStatus.COMPLETED);
  } finally {
    await module.close();
  }
});

test('exports include processor and replay services', async () => {
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey, webhookSecret })],
  }).compile();
  try {
    assert.ok(module.get(StripeEventDispatcher));
    assert.ok(module.get(StripeWebhookReplayService));
  } finally {
    await module.close();
  }
});
