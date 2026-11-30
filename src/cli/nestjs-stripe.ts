#!/usr/bin/env node
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';

type CheckResult = { ok: boolean; name: string; detail: string };

function printHelp(): void {
  console.log(`neststripe — NestJS Stripe toolkit CLI (@neststripe/kit)

Usage:
  npx neststripe init [--dir <path>]
  npx neststripe doctor [--dir <path>]
  npx neststripe validate [--env <file>]
  npx neststripe generate handlers [--dir <path>]
  npx neststripe generate reconciliation-adapter [--dir <path>]
  npx neststripe generate event-store-prisma [--dir <path>]
  npx neststripe generate event-store-typeorm [--dir <path>]

Commands:
  init       Scaffold Stripe module wiring, handlers, and env example files
  doctor     Check common setup mistakes (env, rawBody, deps) without printing secrets
  validate   Validate Stripe env key shapes (api key + webhook secret)
  generate   Scaffold handlers / reconciliation adapter / event-store schemas
`);
}

function ensureDir(filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true });
}

function writeNewFile(filePath: string, contents: string): void {
  if (existsSync(filePath)) {
    console.log(`skip  ${filePath} (already exists)`);
    return;
  }
  ensureDir(filePath);
  writeFileSync(filePath, contents, { encoding: 'utf8' });
  console.log(`wrote ${filePath}`);
}

function flagValue(args: string[], name: string, fallback = ''): string {
  const index = args.indexOf(name);
  if (index >= 0 && args[index + 1]) return args[index + 1];
  return fallback;
}

function readEnvFile(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  const env: Record<string, string> = {};
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

function findFiles(root: string, matcher: (name: string) => boolean, max = 40): string[] {
  const found: string[] = [];
  const stack = [root];
  while (stack.length && found.length < max) {
    const current = stack.pop() as string;
    let entries: string[] = [];
    try {
      entries = readdirSync(current);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
      const full = join(current, entry);
      try {
        const stat = statSync(full);
        if (stat.isDirectory()) stack.push(full);
        else if (matcher(entry)) found.push(full);
      } catch {
        continue;
      }
    }
  }
  return found;
}

function runInit(targetDir: string): void {
  const root = resolve(process.cwd(), targetDir);
  const stripeDir = join(root, 'src', 'stripe');

  writeNewFile(
    join(stripeDir, 'stripe-kit.module.ts'),
    `import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  StripeModule,
  InMemoryStripeWebhookEventStore,
  NestLoggerStripeObservability,
} from '@neststripe/kit';
import { BillingHandlers } from './billing.handlers';

@Module({
  imports: [
    ConfigModule.forRoot(),
    StripeModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      global: true,
      webhook: { enabled: true, path: 'stripe/webhooks' },
      exceptionFilter: true,
      healthCheck: { enabled: true },
      webhookEventStore: { useClass: InMemoryStripeWebhookEventStore },
      observability: { useClass: NestLoggerStripeObservability },
      defaults: {
        currency: 'usd',
        statementDescriptorSuffix: 'ORDER',
      },
      useFactory: (config: ConfigService) => ({
        apiKey: config.getOrThrow<string>('STRIPE_SECRET_KEY'),
        webhookSecret: config.getOrThrow<string>('STRIPE_WEBHOOK_SECRET'),
      }),
    }),
  ],
  providers: [BillingHandlers],
  exports: [StripeModule],
})
export class StripeKitModule {}
`,
  );

  writeNewFile(
    join(stripeDir, 'billing.handlers.ts'),
    `import { Injectable, Logger } from '@nestjs/common';
import {
  OnPaymentSucceeded,
  OnCheckoutCompleted,
  OnInvoicePaymentFailed,
  assertPaymentIntentEvent,
  assertCheckoutSessionEvent,
  type TypedStripeEvent,
} from '@neststripe/kit';

@Injectable()
export class BillingHandlers {
  private readonly logger = new Logger(BillingHandlers.name);

  @OnPaymentSucceeded()
  onPaid(event: TypedStripeEvent<'payment_intent.succeeded'>) {
    const paymentIntent = assertPaymentIntentEvent(event);
    this.logger.log(\`Payment succeeded: \${paymentIntent.id}\`);
  }

  @OnCheckoutCompleted()
  onCheckout(event: TypedStripeEvent<'checkout.session.completed'>) {
    const session = assertCheckoutSessionEvent(event);
    this.logger.log(\`Checkout completed: \${session.id}\`);
  }

  @OnInvoicePaymentFailed()
  onInvoiceFailed(event: TypedStripeEvent<'invoice.payment_failed'>) {
    this.logger.warn(\`Invoice payment failed: \${event.id}\`);
  }
}
`,
  );

  writeNewFile(
    join(root, '.env.stripe.example'),
    `STRIPE_SECRET_KEY=sk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
NODE_ENV=development
`,
  );

  writeNewFile(
    join(root, 'src', 'main.stripe-snippet.ts'),
    `import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  await app.listen(3000);
}

bootstrap();
`,
  );

  console.log(`
Done. Next:
1. Import StripeKitModule into AppModule
2. Copy .env.stripe.example values into .env
3. Keep NestFactory.create(AppModule, { rawBody: true })
4. Swap InMemoryStripeWebhookEventStore for Redis/Prisma/TypeORM in production
`);
}

function runDoctor(targetDir: string): void {
  const root = resolve(process.cwd(), targetDir);
  const checks: CheckResult[] = [];
  const envPath = existsSync(join(root, '.env'))
    ? join(root, '.env')
    : existsSync(join(root, '.env.stripe.example'))
      ? join(root, '.env.stripe.example')
      : '';
  const env = envPath ? readEnvFile(envPath) : { ...process.env } as Record<string, string>;

  const apiKey = env.STRIPE_SECRET_KEY ?? env.STRIPE_API_KEY ?? '';
  checks.push({
    ok: /^(sk|rk)_(test|live)_/.test(apiKey),
    name: 'Stripe secret key shape',
    detail: apiKey
      ? 'present (value hidden)'
      : 'missing STRIPE_SECRET_KEY (checked .env / process.env)',
  });

  const webhookSecret = env.STRIPE_WEBHOOK_SECRET ?? '';
  checks.push({
    ok: webhookSecret.startsWith('whsec_'),
    name: 'Webhook secret shape',
    detail: webhookSecret
      ? 'present (value hidden)'
      : 'missing STRIPE_WEBHOOK_SECRET',
  });

  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.peerDependencies,
    };
    checks.push({
      ok: Boolean(deps.stripe),
      name: 'stripe dependency',
      detail: deps.stripe ? `found (${deps.stripe})` : 'add stripe@^18',
    });
    checks.push({
      ok: Boolean(deps['@nestjs/common'] && deps['@nestjs/core']),
      name: 'NestJS dependencies',
      detail:
        deps['@nestjs/common'] && deps['@nestjs/core']
          ? 'found'
          : 'add @nestjs/common and @nestjs/core',
    });
  } else {
    checks.push({
      ok: false,
      name: 'package.json',
      detail: 'not found in target directory',
    });
  }

  const mains = findFiles(root, (name) => /^main\.(ts|js)$/.test(name));
  const rawBodyHit = mains.some((file) =>
    /rawBody\s*:\s*true/.test(readFileSync(file, 'utf8')),
  );
  checks.push({
    ok: rawBodyHit || mains.length === 0,
    name: 'rawBody enabled',
    detail: rawBodyHit
      ? 'found NestFactory rawBody: true'
      : mains.length === 0
        ? 'no main.ts/js found (skipped)'
        : 'missing rawBody: true — Stripe webhooks will fail signature verify',
  });

  let failed = 0;
  for (const check of checks) {
    const mark = check.ok ? 'PASS' : 'FAIL';
    if (!check.ok) failed += 1;
    console.log(`${mark}  ${check.name} — ${check.detail}`);
  }
  if (failed > 0) {
    console.error(`\ndoctor found ${failed} issue(s)`);
    process.exitCode = 1;
    return;
  }
  console.log('\ndoctor looks good');
}

function runValidate(envFile: string): void {
  const path = resolve(process.cwd(), envFile || '.env');
  const fromFile = existsSync(path) ? readEnvFile(path) : {};
  const apiKey = fromFile.STRIPE_SECRET_KEY ?? process.env.STRIPE_SECRET_KEY ?? '';
  const webhookSecret =
    fromFile.STRIPE_WEBHOOK_SECRET ?? process.env.STRIPE_WEBHOOK_SECRET ?? '';

  const errors: string[] = [];
  if (!/^(sk|rk)_(test|live)_/.test(apiKey)) {
    errors.push('STRIPE_SECRET_KEY looks invalid or missing');
  }
  if (webhookSecret && !webhookSecret.startsWith('whsec_')) {
    errors.push('STRIPE_WEBHOOK_SECRET looks invalid');
  }
  if (!webhookSecret) {
    errors.push('STRIPE_WEBHOOK_SECRET missing (required when webhooks are enabled)');
  }

  if (errors.length) {
    for (const error of errors) console.error(`FAIL  ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log('PASS  Stripe env looks valid (secrets not printed)');
}

function runGenerate(kind: string, targetDir: string): void {
  const root = resolve(process.cwd(), targetDir);
  if (kind === 'handlers') {
    writeNewFile(
      join(root, 'src', 'stripe', 'billing.handlers.ts'),
      `import { Injectable, Logger } from '@nestjs/common';
import {
  OnPaymentSucceeded,
  OnPaymentFailed,
  OnCheckoutCompleted,
  OnSubscriptionCanceled,
  OnInvoicePaid,
  OnInvoicePaymentFailed,
  assertPaymentIntentEvent,
  assertCheckoutSessionEvent,
  type TypedStripeEvent,
} from '@neststripe/kit';

@Injectable()
export class BillingHandlers {
  private readonly logger = new Logger(BillingHandlers.name);

  @OnPaymentSucceeded()
  onPaid(event: TypedStripeEvent<'payment_intent.succeeded'>) {
    const paymentIntent = assertPaymentIntentEvent(event);
    this.logger.log(\`Paid \${paymentIntent.id}\`);
  }

  @OnPaymentFailed()
  onFailed(event: TypedStripeEvent<'payment_intent.payment_failed'>) {
    this.logger.warn(\`Payment failed \${event.id}\`);
  }

  @OnCheckoutCompleted()
  onCheckout(event: TypedStripeEvent<'checkout.session.completed'>) {
    const session = assertCheckoutSessionEvent(event);
    this.logger.log(\`Checkout \${session.id}\`);
  }

  @OnSubscriptionCanceled()
  onCanceled(event: TypedStripeEvent<'customer.subscription.deleted'>) {
    this.logger.log(\`Subscription canceled \${event.id}\`);
  }

  @OnInvoicePaid()
  onInvoicePaid(event: TypedStripeEvent<'invoice.paid'>) {
    this.logger.log(\`Invoice paid \${event.id}\`);
  }

  @OnInvoicePaymentFailed()
  onInvoiceFailed(event: TypedStripeEvent<'invoice.payment_failed'>) {
    this.logger.warn(\`Invoice failed \${event.id}\`);
  }
}
`,
    );
    return;
  }

  if (kind === 'reconciliation-adapter') {
    writeNewFile(
      join(root, 'src', 'stripe', 'my-reconciliation.adapter.ts'),
      `import { Injectable } from '@nestjs/common';
import type {
  StripeLocalPaymentRecord,
  StripeReconciliationAdapter,
  StripeReconciliationDiscrepancy,
} from '@neststripe/kit';

@Injectable()
export class MyReconciliationAdapter implements StripeReconciliationAdapter {
  async findLocalPayment(paymentIntentId: string): Promise<StripeLocalPaymentRecord | null> {
    return null;
  }

  async listPendingLocalPayments() {
    return { items: [] as StripeLocalPaymentRecord[] };
  }

  async applyCorrection(discrepancy: StripeReconciliationDiscrepancy): Promise<void> {
    void discrepancy;
  }
}
`,
    );
    return;
  }

  if (kind === 'event-store-prisma') {
    writeNewFile(
      join(root, 'prisma', 'stripe-webhook-event.prisma'),
      `model StripeWebhookEvent {
  eventId     String    @id
  eventType   String
  status      String
  claimToken  String?
  attempts    Int       @default(0)
  lockedUntil DateTime?
  lastError   String?
  payload     Json?
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt

  @@index([status, updatedAt])
}
`,
    );
    return;
  }

  if (kind === 'event-store-typeorm') {
    writeNewFile(
      join(root, 'src', 'stripe', 'stripe-webhook-event.entity.ts'),
      `import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('stripe_webhook_events')
export class StripeWebhookEventEntity {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  eventId!: string;

  @Column({ type: 'varchar', length: 255 })
  eventType!: string;

  @Index()
  @Column({ type: 'varchar', length: 32 })
  status!: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  claimToken!: string | null;

  @Column({ type: 'int', default: 0 })
  attempts!: number;

  @Column({ type: 'timestamptz', nullable: true })
  lockedUntil!: Date | null;

  @Column({ type: 'text', nullable: true })
  lastError!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  payload!: unknown | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
`,
    );
    return;
  }

  console.error(`Unknown generate target: ${kind}`);
  printHelp();
  process.exitCode = 1;
}

function main(argv: string[]): void {
  const [command, ...rest] = argv;
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  if (command === 'init') {
    runInit(flagValue(rest, '--dir', '.'));
    return;
  }

  if (command === 'doctor') {
    runDoctor(flagValue(rest, '--dir', '.'));
    return;
  }

  if (command === 'validate') {
    runValidate(flagValue(rest, '--env', '.env'));
    return;
  }

  if (command === 'generate') {
    const kind = rest[0];
    if (!kind) {
      console.error('generate requires a target');
      printHelp();
      process.exitCode = 1;
      return;
    }
    runGenerate(kind, flagValue(rest, '--dir', '.'));
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

main(process.argv.slice(2));
