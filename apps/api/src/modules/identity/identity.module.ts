import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { LoginUseCase } from './application/login.use-case.js';
import { LogoutUseCase } from './application/logout.use-case.js';
import { RefreshSessionUseCase } from './application/refresh-session.use-case.js';
import { SessionIssuer } from './application/session-issuer.js';
import { StepUpUseCase } from './application/step-up.use-case.js';
import { SwitchTenantUseCase } from './application/switch-tenant.use-case.js';
import { VerifyMfaUseCase } from './application/verify-mfa.use-case.js';
import { SESSION_STORE, USER_ACCOUNTS, USER_MEMBERSHIPS } from './domain/ports.js';
import { PgSessionStore } from './infrastructure/pg-session-store.js';
import { PgUserAccounts } from './infrastructure/pg-user-accounts.js';
import { PgUserMemberships } from './infrastructure/pg-user-memberships.js';
import { AuthController } from './interface/auth.controller.js';

/** Identidade: login, MFA, sessões e troca de tenant (PLANEJAMENTO §6.1). */
@Module({
  imports: [AuthModule],
  controllers: [AuthController],
  providers: [
    { provide: USER_ACCOUNTS, useClass: PgUserAccounts },
    { provide: USER_MEMBERSHIPS, useClass: PgUserMemberships },
    { provide: SESSION_STORE, useClass: PgSessionStore },
    SessionIssuer,
    LoginUseCase,
    VerifyMfaUseCase,
    SwitchTenantUseCase,
    RefreshSessionUseCase,
    LogoutUseCase,
    StepUpUseCase,
  ],
})
export class IdentityModule {}
