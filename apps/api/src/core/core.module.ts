import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import pg from 'pg';
import { ProblemDetailsFilter } from './errors/problem-details.filter.js';
import { APP_CONFIG, loadConfig, type AppConfig } from './config/config.js';
import { DB_POOL, TenantDatabase } from './db/tenant-database.js';
import { CLOCK, SystemClock } from './time/clock.js';

/** Infraestrutura compartilhada por todos os módulos: config, relógio e banco. */
@Global()
@Module({
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig(process.env) },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: DB_POOL,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new pg.Pool({ connectionString: config.databaseUrl }),
    },
    TenantDatabase,
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
  exports: [APP_CONFIG, CLOCK, DB_POOL, TenantDatabase],
})
export class CoreModule implements OnApplicationShutdown {
  constructor(@Inject(DB_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
