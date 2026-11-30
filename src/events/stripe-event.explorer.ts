import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { DiscoveryService, Reflector } from '@nestjs/core';
import { ON_STRIPE_EVENT } from '../stripe.constants';
import { StripeEventDispatcher } from './stripe-event.dispatcher';

@Injectable()
export class StripeEventExplorer implements OnModuleInit {
  private readonly logger = new Logger(StripeEventExplorer.name);

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly reflector: Reflector,
    private readonly dispatcher: StripeEventDispatcher,
  ) {}

  onModuleInit(): void {
    const wrappers = [...this.discovery.getProviders(), ...this.discovery.getControllers()].filter(
      (wrapper) => wrapper.instance && !wrapper.isAlias,
    );

    for (const wrapper of wrappers) {
      const instance = wrapper.instance as Record<string, unknown>;
      const prototype = Object.getPrototypeOf(instance) as object | null;
      if (!prototype) continue;

      for (const methodName of this.getMethodNames(prototype)) {
        const handler = instance[methodName];
        if (typeof handler !== 'function') continue;

        const events = this.reflector.get<string[] | undefined>(ON_STRIPE_EVENT, handler);
        if (!events?.length) continue;

        for (const eventName of events) {
          this.dispatcher.register(eventName, (event) =>
            (handler as Function).call(instance, event),
          );
          this.logger.log(
            `Mapped @OnStripeEvent(${eventName}) -> ${instance.constructor?.name}.${methodName}`,
          );
        }
      }
    }
  }

  private getMethodNames(prototype: object): string[] {
    const names = new Set<string>();
    let current: object | null = prototype;
    while (current && current !== Object.prototype) {
      for (const name of Object.getOwnPropertyNames(current)) {
        if (name === 'constructor') continue;
        const descriptor = Object.getOwnPropertyDescriptor(current, name);
        if (!descriptor || descriptor.get || descriptor.set) continue;
        if (typeof (current as Record<string, unknown>)[name] !== 'function') continue;
        names.add(name);
      }
      current = Object.getPrototypeOf(current);
    }
    return [...names];
  }
}
