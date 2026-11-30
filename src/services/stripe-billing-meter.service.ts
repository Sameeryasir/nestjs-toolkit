import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { InjectStripe } from '../decorators/inject-stripe.decorator';
import { getStripeIdempotencyKeyFromContext } from '../utils/stripe-idempotency';

export interface CreateBillingMeterInput {
  displayName: string;
  eventName: string;
  aggregation?: Stripe.Billing.MeterCreateParams.DefaultAggregation.Formula;
  customerMappingKey?: string;
  valueSettingsKey?: string;
  eventTimeWindow?: Stripe.Billing.MeterCreateParams.EventTimeWindow;
}

export interface RecordMeterEventInput {
  eventName: string;
  customerId: string;
  value?: number | string;
  identifier?: string;
  timestamp?: number;
  payload?: Record<string, string>;
}

@Injectable()
export class StripeBillingMeterService {
  constructor(@InjectStripe() private readonly stripe: Stripe) {}

  create(params: Stripe.Billing.MeterCreateParams, options?: Stripe.RequestOptions) {
    return this.stripe.billing.meters.create(params, this.withIdempotency(options));
  }

  retrieve(id: string, options?: Stripe.RequestOptions) {
    return this.stripe.billing.meters.retrieve(id, {}, options);
  }

  update(
    id: string,
    params: Stripe.Billing.MeterUpdateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.billing.meters.update(id, params, this.withIdempotency(options));
  }

  list(params: Stripe.Billing.MeterListParams = {}, options?: Stripe.RequestOptions) {
    return this.stripe.billing.meters.list(params, options);
  }

  deactivate(
    id: string,
    params: Stripe.Billing.MeterDeactivateParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.billing.meters.deactivate(id, params, options);
  }

  reactivate(
    id: string,
    params: Stripe.Billing.MeterReactivateParams = {},
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.billing.meters.reactivate(id, params, options);
  }

  listEventSummaries(
    id: string,
    params: Stripe.Billing.MeterListEventSummariesParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.billing.meters.listEventSummaries(id, params, options);
  }

  createMeterEvent(
    params: Stripe.Billing.MeterEventCreateParams,
    options?: Stripe.RequestOptions,
  ) {
    return this.stripe.billing.meterEvents.create(params, this.withIdempotency(options));
  }

  createMeter(
    input: CreateBillingMeterInput,
    options?: Stripe.RequestOptions,
  ) {
    return this.create(
      {
        display_name: input.displayName,
        event_name: input.eventName,
        default_aggregation: {
          formula: input.aggregation ?? 'sum',
        },
        customer_mapping: {
          event_payload_key: input.customerMappingKey ?? 'stripe_customer_id',
          type: 'by_id',
        },
        value_settings: {
          event_payload_key: input.valueSettingsKey ?? 'value',
        },
        event_time_window: input.eventTimeWindow,
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          `meter-${input.eventName}`,
      },
    );
  }

  recordUsage(input: RecordMeterEventInput, options?: Stripe.RequestOptions) {
    const payload: Record<string, string> = {
      stripe_customer_id: input.customerId,
      value: String(input.value ?? 1),
      ...input.payload,
    };

    return this.createMeterEvent(
      {
        event_name: input.eventName,
        payload,
        identifier: input.identifier,
        timestamp: input.timestamp,
      },
      {
        ...options,
        idempotencyKey:
          options?.idempotencyKey ??
          getStripeIdempotencyKeyFromContext() ??
          input.identifier,
      },
    );
  }

  private withIdempotency(options?: Stripe.RequestOptions): Stripe.RequestOptions | undefined {
    const key = options?.idempotencyKey ?? getStripeIdempotencyKeyFromContext();
    if (!key) return options;
    return { ...options, idempotencyKey: key };
  }
}
