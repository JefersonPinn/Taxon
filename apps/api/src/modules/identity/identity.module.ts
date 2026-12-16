import { Module } from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module.js';
import { CreateSupportGrantUseCase } from './application/create-support-grant.use-case.js';
import { CredentialVerifier } from './application/credential-verifier.js';
import { EnterSupportUseCase } from './application/enter-support.use-case.js';
import { GetMeUseCase } from './application/get-me.use-case.js';
import { LoginUseCase } from './application/login.use-case.js';
import { LogoutUseCase } from './application/logout.use-case.js';
import { MfaChecker } from './application/mfa-checker.js';
import { RefreshSessionUseCase } from './application/refresh-session.use-case.js';
import { SessionIssuer } from './application/session-issuer.js';
import { StepUpUseCase } from './application/step-up.use-case.js';
import { SUPPORT_GRANTS } from './application/support-grants.port.js';
import { SwitchTenantUseCase } from './application/switch-tenant.use-case.js';
import { VerifyMfaUseCase } from './application/verify-mfa.use-case.js';
import { SESSION_STORE, USER_ACCOUNTS, USER_MEMBERSHIPS } from './domain/ports.js';
import { PgSessionStore } from './infrastructure/pg-session-store.js';
import { PgSupportGrants } from './infrastructure/pg-support-grants.js';
import { PgUserAccounts } from './infrastructure/pg-user-accounts.js';
import { PgUserMemberships } from './infrastructure/pg-user-memberships.js';
import { AuthController } from './interface/auth.controller.js';
import { MeController } from './interface/me.controller.js';
import { SupportGrantsController } from './interface/support-grants.controller.js';

/** Identidade: login, MFA, sessões, troca de tenant e acesso de suporte (PLANEJAMENTO §6). */
@Module({
  imports: [AuthModule],
  controllers: [AuthController, MeController, SupportGrantsController],
  providers: [
    { provide: USER_ACCOUNTS, useClass: PgUserAccounts },
    { provide: USER_MEMBERSHIPS, useClass: PgUserMemberships },
    { provide: SESSION_STORE, useClass: PgSessionStore },
    { provide: SUPPORT_GRANTS, useClass: PgSupportGrants },
    CredentialVerifier,
    MfaChecker,
    SessionIssuer,
    LoginUseCase,
    VerifyMfaUseCase,
    SwitchTenantUseCase,
    RefreshSessionUseCase,
    LogoutUseCase,
    StepUpUseCase,
    EnterSupportUseCase,
    GetMeUseCase,
    CreateSupportGrantUseCase,
  ],
})
export class IdentityModule {}
