require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Test } = require('@nestjs/testing');
const {
  StripeModule,
  STRIPE_CLIENT,
  StripeProductService,
  StripePriceService,
  StripeCouponService,
  StripePromotionCodeService,
  StripeDisputeService,
  StripeBalanceService,
  StripeTaxService,
  StripeBillingMeterService,
  StripeMoney,
  toStripeMinorUnits,
  fromStripeMinorUnits,
  formatStripeMoney,
  stripeListToArray,
  iterateStripeList,
} = require('../dist');

const apiKey = 'sk_test_placeholder';

test('phase 2 domain services are registered', async () => {
  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  }).compile();
  try {
    assert.ok(module.get(StripeProductService));
    assert.ok(module.get(StripePriceService));
    assert.ok(module.get(StripeCouponService));
    assert.ok(module.get(StripePromotionCodeService));
    assert.ok(module.get(StripeDisputeService));
    assert.ok(module.get(StripeBalanceService));
    assert.ok(module.get(StripeTaxService));
    assert.ok(module.get(StripeBillingMeterService));
  } finally {
    await module.close();
  }
});

test('StripeMoney converts major/minor units and formats', () => {
  assert.equal(toStripeMinorUnits(19.99, 'usd'), 1999);
  assert.equal(fromStripeMinorUnits(1999, 'usd'), 19.99);
  assert.equal(toStripeMinorUnits(1500, 'jpy'), 1500);
  assert.equal(fromStripeMinorUnits(1500, 'jpy'), 1500);
  assert.equal(toStripeMinorUnits(1.234, 'bhd'), 1234);
  assert.equal(StripeMoney.toMinorUnits(10, 'usd'), 1000);
  assert.match(formatStripeMoney(1999, 'usd'), /19\.99|\$19\.99/);
});

test('product/price helpers forward to Stripe SDK', async () => {
  const calls = [];
  const mock = {
    products: {
      create: (...args) => {
        calls.push(['products.create', ...args]);
        return Promise.resolve({ id: 'prod_1', name: args[0].name });
      },
      retrieve: (...args) => {
        calls.push(['products.retrieve', ...args]);
        return Promise.resolve({ id: args[0] });
      },
    },
    prices: {
      create: (...args) => {
        calls.push(['prices.create', ...args]);
        return Promise.resolve({ id: 'price_1', ...args[0] });
      },
      list: (...args) => {
        calls.push(['prices.list', ...args]);
        return Promise.resolve({ data: [], has_more: false });
      },
    },
  };

  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey, defaults: { currency: 'eur' } })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();

  try {
    const products = module.get(StripeProductService);
    const prices = module.get(StripePriceService);

    const created = await products.createWithPrice({
      name: 'Pro',
      amount: 2500,
      interval: 'month',
    });
    assert.equal(created.product.id, 'prod_1');
    assert.equal(created.price.id, 'price_1');
    assert.equal(calls[0][0], 'products.create');
    assert.equal(calls[1][0], 'prices.create');
    assert.equal(calls[1][1].currency, 'eur');
    assert.equal(calls[1][1].recurring.interval, 'month');

    await prices.createOneTime({ productId: 'prod_1', amount: 999 });
    assert.equal(calls[2][0], 'prices.create');
    assert.equal(calls[2][1].unit_amount, 999);
    assert.equal(calls[2][1].currency, 'eur');
  } finally {
    await module.close();
  }
});

test('coupon and promotion code helpers', async () => {
  const calls = [];
  const mock = {
    coupons: {
      create: (...args) => {
        calls.push(['coupons.create', ...args]);
        return Promise.resolve({ id: 'coup_1', ...args[0] });
      },
    },
    promotionCodes: {
      create: (...args) => {
        calls.push(['promotionCodes.create', ...args]);
        return Promise.resolve({ id: 'promo_1', ...args[0] });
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
    await module.get(StripeCouponService).createPercentOff({ percentOff: 20 });
    await module.get(StripeCouponService).createAmountOff({ amountOff: 500, currency: 'usd' });
    await module.get(StripePromotionCodeService).createForCoupon({
      couponId: 'coup_1',
      code: 'SAVE20',
    });

    assert.equal(calls[0][1].percent_off, 20);
    assert.equal(calls[1][1].amount_off, 500);
    assert.equal(calls[2][1].coupon, 'coup_1');
    assert.equal(calls[2][1].code, 'SAVE20');
  } finally {
    await module.close();
  }
});

test('dispute evidence helpers submit or stage', async () => {
  const calls = [];
  const mock = {
    disputes: {
      update: (...args) => {
        calls.push(args);
        return Promise.resolve({ id: args[0], ...args[1] });
      },
      close: (id) => Promise.resolve({ id, status: 'lost' }),
    },
  };

  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();

  try {
    const disputes = module.get(StripeDisputeService);
    await disputes.submitEvidence('dp_1', { customer_name: 'Ada' });
    await disputes.stageEvidence('dp_1', { customer_email_address: 'a@b.com' });
    assert.equal(calls[0][1].submit, true);
    assert.equal(calls[1][1].submit, false);
  } finally {
    await module.close();
  }
});

test('balance transfer and payout helpers', async () => {
  const calls = [];
  const mock = {
    balance: {
      retrieve: (...args) => {
        calls.push(['balance.retrieve', ...args]);
        return Promise.resolve({ object: 'balance' });
      },
    },
    balanceTransactions: {
      list: () => Promise.resolve({ data: [] }),
    },
    transfers: {
      create: (...args) => {
        calls.push(['transfers.create', ...args]);
        return Promise.resolve({ id: 'tr_1', ...args[0] });
      },
      createReversal: (...args) => {
        calls.push(['transfers.reverse', ...args]);
        return Promise.resolve({ id: 'trr_1' });
      },
    },
    payouts: {
      create: (...args) => {
        calls.push(['payouts.create', ...args]);
        return Promise.resolve({ id: 'po_1', ...args[0] });
      },
    },
  };

  const module = await Test.createTestingModule({
    imports: [StripeModule.forRoot({ apiKey, defaults: { currency: 'usd' } })],
  })
    .overrideProvider(STRIPE_CLIENT)
    .useValue(mock)
    .compile();

  try {
    const balance = module.get(StripeBalanceService);
    await balance.retrieve();
    await balance.transferToConnectedAccount({
      amount: 1000,
      destination: 'acct_1',
      transferGroup: 'order_1',
    });
    await balance.payout({ amount: 500 });
    await balance.reverseTransfer('tr_1');

    assert.equal(calls[0][0], 'balance.retrieve');
    assert.equal(calls[1][1].destination, 'acct_1');
    assert.equal(calls[2][1].amount, 500);
    assert.equal(calls[3][0], 'transfers.reverse');
  } finally {
    await module.close();
  }
});

test('tax calculation and billing meter helpers', async () => {
  const calls = [];
  const mock = {
    tax: {
      calculations: {
        create: (...args) => {
          calls.push(['tax.calc', ...args]);
          return Promise.resolve({ id: 'taxcalc_1', ...args[0] });
        },
      },
      settings: {
        retrieve: () => Promise.resolve({ object: 'tax.settings' }),
      },
      transactions: {
        createFromCalculation: (...args) => {
          calls.push(['tax.tx', ...args]);
          return Promise.resolve({ id: 'tax_1' });
        },
      },
    },
    taxRates: {
      create: (...args) => {
        calls.push(['taxRates.create', ...args]);
        return Promise.resolve({ id: 'txr_1' });
      },
    },
    taxCodes: {
      list: () => Promise.resolve({ data: [] }),
    },
    billing: {
      meters: {
        create: (...args) => {
          calls.push(['meters.create', ...args]);
          return Promise.resolve({ id: 'mtr_1', ...args[0] });
        },
      },
      meterEvents: {
        create: (...args) => {
          calls.push(['meterEvents.create', ...args]);
          return Promise.resolve({ identifier: args[0].identifier });
        },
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
    await module.get(StripeTaxService).calculate({
      lineItems: [{ amount: 1000, reference: 'sku_1' }],
      customerId: 'cus_1',
    });
    await module.get(StripeBillingMeterService).createMeter({
      displayName: 'API calls',
      eventName: 'api_call',
    });
    await module.get(StripeBillingMeterService).recordUsage({
      eventName: 'api_call',
      customerId: 'cus_1',
      value: 3,
      identifier: 'evt_usage_1',
    });

    assert.equal(calls[0][0], 'tax.calc');
    assert.equal(calls[0][1].customer, 'cus_1');
    assert.equal(calls[1][0], 'meters.create');
    assert.equal(calls[1][1].event_name, 'api_call');
    assert.equal(calls[2][0], 'meterEvents.create');
    assert.equal(calls[2][1].payload.stripe_customer_id, 'cus_1');
    assert.equal(calls[2][1].payload.value, '3');
  } finally {
    await module.close();
  }
});

test('list iterators collect auto-paged results', async () => {
  const items = [{ id: '1' }, { id: '2' }, { id: '3' }];
  const list = {
    data: items,
    async *[Symbol.asyncIterator]() {
      for (const item of items) yield item;
    },
    autoPagingToArray: async ({ limit }) => items.slice(0, limit),
  };

  assert.deepEqual(await stripeListToArray(list, { max: 2 }), [{ id: '1' }, { id: '2' }]);

  const seen = [];
  for await (const item of iterateStripeList(list, { max: 2 })) {
    seen.push(item.id);
  }
  assert.deepEqual(seen, ['1', '2']);
});
