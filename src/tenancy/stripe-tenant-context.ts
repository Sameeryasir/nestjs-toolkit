import { AsyncLocalStorage } from 'node:async_hooks';

export type StripeTenantContextStore = {
  tenantId: string;
  source?: string;
};

const storage = new AsyncLocalStorage<StripeTenantContextStore>();

export function runWithStripeTenant<T>(
  tenantId: string,
  fn: () => T,
  source = 'trusted-app-context',
): T {
  if (typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new Error('tenantId is required and must come from trusted application context');
  }
  return storage.run({ tenantId: tenantId.trim(), source }, fn);
}

export async function runWithStripeTenantAsync<T>(
  tenantId: string,
  fn: () => Promise<T>,
  source = 'trusted-app-context',
): Promise<T> {
  if (typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new Error('tenantId is required and must come from trusted application context');
  }
  return storage.run({ tenantId: tenantId.trim(), source }, fn);
}

export function getStripeTenantId(): string | undefined {
  return storage.getStore()?.tenantId;
}

export function getStripeTenantContext(): StripeTenantContextStore | undefined {
  return storage.getStore();
}
