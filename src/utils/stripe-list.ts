export type StripeAutoPagingList<T> = AsyncIterable<T> & {
  autoPagingToArray?: (opts: { limit: number }) => Promise<T[]>;
  autoPagingEach?: (
    handler: (item: T) => void | boolean | Promise<void | boolean>,
  ) => Promise<void>;
  data?: T[];
};

export interface IterateStripeListOptions {
  max?: number;
}

export async function stripeListToArray<T>(
  list: StripeAutoPagingList<T>,
  options: IterateStripeListOptions = {},
): Promise<T[]> {
  const max = options.max ?? 10_000;
  if (typeof list.autoPagingToArray === 'function') {
    return list.autoPagingToArray({ limit: max });
  }

  const rows: T[] = [];
  for await (const item of list) {
    rows.push(item);
    if (rows.length >= max) break;
  }
  return rows;
}

export async function* iterateStripeList<T>(
  list: StripeAutoPagingList<T>,
  options: IterateStripeListOptions = {},
): AsyncGenerator<T, void, void> {
  const max = options.max ?? Number.POSITIVE_INFINITY;
  let count = 0;
  for await (const item of list) {
    if (count >= max) return;
    count += 1;
    yield item;
  }
}
