import {
  Global,
  Inject,
  Module,
  type MiddlewareConsumer,
  type NestModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import pg from 'pg';
import { AuditService } from './audit/audit.service.js';
import { Outbox } from './outbox/outbox.js';
import { APP_CONFIG, loadConfig, type AppConfig } from './config/config.js';
import { RequestContextMiddleware } from './context/request-context.middleware.js';
import { RequestContext } from './context/request-context.js';
import { KMS, LocalKms } from './crypto/envelope.js';
import { PersonalDataKeys } from './crypto/personal-data-keys.js';
import { RandomTokenGenerator, TOKEN_GENERATOR } from './crypto/token-generator.js';
import { DB_POOL, TenantDatabase } from './db/tenant-database.js';
import { UnitOfWork } from './db/unit-of-work.js';
import { ProblemDetailsFilter } from './errors/problem-details.filter.js';
import { ID_GENERATOR, UuidV7Generator } from './ids/id-generator.js';
import { CLOCK, SystemClock } from './time/clock.js';
import { StateMachineService } from './workflow/state-machine.service.js';

/** Infraestrutura compartilhada por todos os módulos: config, portas de tempo/ids/tokens e banco. */
@Global()
@Module({
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig(process.env) },
    { provide: CLOCK, useClass: SystemClock },
    { provide: ID_GENERATOR, useClass: UuidV7Generator },
    { provide: TOKEN_GENERATOR, useClass: RandomTokenGenerator },
    {
      provide: DB_POOL,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new pg.Pool({ connectionString: config.databaseUrl }),
    },
    {
      provide: KMS,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new LocalKms(config.kmsLocalMasterKey),
    },
    PersonalDataKeys,
    TenantDatabase,
    RequestContext,
    UnitOfWork,
    AuditService,
    Outbox,
    StateMachineService,
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
  exports: [
    APP_CONFIG,
    CLOCK,
    ID_GENERATOR,
    TOKEN_GENERATOR,
    DB_POOL,
    TenantDatabase,
    RequestContext,
    UnitOfWork,
    PersonalDataKeys,
    AuditService,
    Outbox,
    StateMachineService,
  ],
})
export class CoreModule implements NestModule, OnApplicationShutdown {
  constructor(@Inject(DB_POOL) private readonly pool: pg.Pool) {}

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('{*path}');
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
