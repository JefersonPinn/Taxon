import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { CLOCK, type Clock } from '../time/clock.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthGuard } from './auth.guard.js';
import { PermissionGuard } from './permission.guard.js';
import { SessionGrantsRepository } from './session-grants.repository.js';

/**
 * Autenticação e autorização globais (PLANEJAMENTO §5.2, "Autorização por request").
 * A ordem dos APP_GUARD é a ordem de execução: autenticação (401) antes de permissão (403).
 */
@Module({
  providers: [
    {
      provide: AccessTokenService,
      inject: [APP_CONFIG, CLOCK],
      useFactory: (config: AppConfig, clock: Clock) =>
        new AccessTokenService(config.jwtPrivateKey, clock),
    },
    SessionGrantsRepository,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
  exports: [AccessTokenService],
})
export class AuthModule {}
