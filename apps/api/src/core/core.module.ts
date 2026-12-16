import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import pg from 'pg';
import { APP_CONFIG, loadConfig, type AppConfig } from './config/config.js';
import { RandomTokenGenerator, TOKEN_GENERATOR } from './crypto/token-generator.js';
import { DB_POOL, TenantDatabase } from './db/tenant-database.js';
import { ProblemDetailsFilter } from './errors/problem-details.filter.js';
import { ID_GENERATOR, UuidV7Generator } from './ids/id-generator.js';
import { CLOCK, SystemClock } from './time/clock.js';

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
    TenantDatabase,
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
  exports: [APP_CONFIG, CLOCK, ID_GENERATOR, TOKEN_GENERATOR, DB_POOL, TenantDatabase],
})
export class CoreModule implements OnApplicationShutdown {
  constructor(@Inject(DB_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
