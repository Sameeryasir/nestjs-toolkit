import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';

export interface StripeHealthResult {
  status: 'up' | 'down';
  checkedAt: string;
  detail?: string;
}

@Injectable()
export class StripeHealthService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  async check(): Promise<StripeHealthResult> {
    const checkedAt = new Date().toISOString();
    try {
      await this.stripe.balance.retrieve();
      return { status: 'up', checkedAt };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return { status: 'down', checkedAt, detail };
    }
  }

  async assertHealthy(): Promise<StripeHealthResult> {
    const result = await this.check();
    if (result.status !== 'up') {
      throw new Error(`Stripe health check failed: ${result.detail ?? 'unknown error'}`);
    }
    return result;
  }
}
