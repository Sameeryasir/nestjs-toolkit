import {
  Controller,
  Get,
  HttpCode,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { StripeHealthService } from '../services/stripe-health.service';

export const DEFAULT_HEALTH_PATH = 'stripe/health';

@Controller()
export class StripeHealthController {
  constructor(private readonly health: StripeHealthService) {}

  @Get()
  @HttpCode(200)
  async check() {
    const result = await this.health.check();
    if (result.status !== 'up') {
      throw new ServiceUnavailableException(result);
    }
    return result;
  }
}

export function applyStripeHealthPath(path?: string): void {
  const normalized = (path ?? DEFAULT_HEALTH_PATH).replace(/^\//, '');
  Reflect.defineMetadata(PATH_METADATA, normalized, StripeHealthController);
}
