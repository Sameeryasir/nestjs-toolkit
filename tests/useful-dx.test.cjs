require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { Test } = require('@nestjs/testing');
const {
  StripeModule,
  STRIPE_CLIENT,
  StripePaymentLinkService,
  StripeReconciliationService,
  InMemoryStripeReconciliationAdapter,
} = require('../dist');

const apiKey = 'sk_test_placeholder';
const cli = join(__dirname, '..', 'dist', 'cli', 'nestjs-stripe.js');

test('payment link helpers forward to Stripe SDK', async () => {
  const calls = [];
  const mock = {
    paymentLinks: {
      create: (...args) => {
        calls.push(args);
        return Promise.resolve({ id: 'plink_1', url: 'https://buy.stripe.com/test', ...args[0] });
      },
      update: (...args) => Promise.resolve({ id: args[0], active: false }),
    },
  };

  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey, defaults: { currency: 'usd' } })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();

  try {
    const links = module.get(StripePaymentLinkService);
    await links.createForPrice({ priceId: 'price_1', quantity: 2 });
    await links.createOneTime({ amount: 1500, productName: 'Seat' });
    await links.deactivate('plink_1');

    assert.equal(calls[0][0].line_items[0].price, 'price_1');
    assert.equal(calls[0][0].line_items[0].quantity, 2);
    assert.equal(calls[1][0].line_items[0].price_data.unit_amount, 1500);
    assert.equal(calls[1][0].line_items[0].price_data.product_data.name, 'Seat');
  } finally {
    await module.close();
  }
});

test('in-memory reconciliation adapter can correct unpaid local rows', async () => {
  const adapter = new InMemoryStripeReconciliationAdapter();
  adapter.seedPayment({
    paymentIntentId: 'pi_fix',
    status: 'unpaid',
    amount: 2000,
    currency: 'usd',
  });

  const mock = {
    paymentIntents: {
      retrieve: async (id) => ({
        id,
        status: 'succeeded',
        amount: 2000,
        currency: 'usd',
        amount_received: 2000,
      }),
    },
  };

  const module = await Test.createTestingModule({
    imports: [
      StripeModule.forRoot({
        apiKey,
        reconciliation: { adapter: { useValue: adapter }, dryRun: false },
      }),
    ],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();

  try {
    const report = await module.get(StripeReconciliationService).checkPayment('pi_fix');
    assert.equal(report.dryRun, false);
    assert.equal(report.corrected, 1);
    assert.equal(adapter.findLocalPayment('pi_fix').status, 'paid');
  } finally {
    await module.close();
  }
});

test('CLI doctor and validate catch bad env without printing secrets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nestjs-stripe-cli-'));
  try {
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        dependencies: {
          stripe: '^18.0.0',
          '@nestjs/common': '^11.0.0',
          '@nestjs/core': '^11.0.0',
        },
      }),
    );
    writeFileSync(
      join(dir, '.env'),
      'STRIPE_SECRET_KEY=bad\nSTRIPE_WEBHOOK_SECRET=also-bad\n',
    );
    writeFileSync(
      join(dir, 'main.ts'),
      'NestFactory.create(AppModule, { rawBody: true });\n',
    );

    const doctor = spawnSync(process.execPath, [cli, 'doctor', '--dir', dir], {
      encoding: 'utf8',
    });
    assert.notEqual(doctor.status, 0);
    assert.match(doctor.stdout + doctor.stderr, /FAIL/);
    assert.doesNotMatch(doctor.stdout + doctor.stderr, /also-bad/);

    const validate = spawnSync(
      process.execPath,
      [cli, 'validate', '--env', join(dir, '.env')],
      { encoding: 'utf8' },
    );
    assert.notEqual(validate.status, 0);
    assert.match(validate.stderr + validate.stdout, /STRIPE_SECRET_KEY/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI generate handlers writes lifecycle scaffold', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nestjs-stripe-gen-'));
  try {
    const result = spawnSync(
      process.execPath,
      [cli, 'generate', 'handlers', '--dir', dir],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 0);
    const file = join(dir, 'src', 'stripe', 'billing.handlers.ts');
    const { readFileSync, existsSync } = require('node:fs');
    assert.equal(existsSync(file), true);
    assert.match(readFileSync(file, 'utf8'), /OnPaymentSucceeded/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
