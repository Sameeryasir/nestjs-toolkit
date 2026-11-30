const ZERO_DECIMAL_CURRENCIES = new Set([
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'ugx',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
]);

const THREE_DECIMAL_CURRENCIES = new Set([
  'bhd',
  'jod',
  'kwd',
  'omr',
  'tnd',
]);

export type StripeMoneyInput = {
  amount: number;
  currency: string;
};

export function normalizeStripeCurrency(currency: string): string {
  if (typeof currency !== 'string' || !currency.trim()) {
    throw new Error('currency is required');
  }
  return currency.trim().toLowerCase();
}

export function isZeroDecimalCurrency(currency: string): boolean {
  return ZERO_DECIMAL_CURRENCIES.has(normalizeStripeCurrency(currency));
}

export function isThreeDecimalCurrency(currency: string): boolean {
  return THREE_DECIMAL_CURRENCIES.has(normalizeStripeCurrency(currency));
}

export function toStripeMinorUnits(amount: number, currency: string): number {
  if (!Number.isFinite(amount)) {
    throw new Error('amount must be a finite number');
  }

  const code = normalizeStripeCurrency(currency);
  if (isZeroDecimalCurrency(code)) {
    return Math.round(amount);
  }
  if (isThreeDecimalCurrency(code)) {
    return Math.round(amount * 1000);
  }
  return Math.round(amount * 100);
}

export function fromStripeMinorUnits(amount: number, currency: string): number {
  if (!Number.isFinite(amount)) {
    throw new Error('amount must be a finite number');
  }

  const code = normalizeStripeCurrency(currency);
  if (isZeroDecimalCurrency(code)) {
    return amount;
  }
  if (isThreeDecimalCurrency(code)) {
    return amount / 1000;
  }
  return amount / 100;
}

export function formatStripeMoney(
  amountMinor: number,
  currency: string,
  locale = 'en-US',
): string {
  const code = normalizeStripeCurrency(currency);
  const major = fromStripeMinorUnits(amountMinor, code);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code.toUpperCase(),
  }).format(major);
}

export const StripeMoney = {
  normalizeCurrency: normalizeStripeCurrency,
  isZeroDecimal: isZeroDecimalCurrency,
  isThreeDecimal: isThreeDecimalCurrency,
  toMinorUnits: toStripeMinorUnits,
  fromMinorUnits: fromStripeMinorUnits,
  format: formatStripeMoney,
};
