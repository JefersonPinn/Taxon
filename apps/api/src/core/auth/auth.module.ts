import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { SecretCipher } from '../crypto/secret-cipher.js';
import { CLOCK, type Clock } from '../time/clock.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthGuard } from './auth.guard.js';
import { ClinicPortalAccess } from './clinic-portal.js';
import { PasswordHasher } from './password-hasher.js';
import { PermissionRequirementsGuard } from './permission-requirements.guard.js';
import { ProfessionalCredentialsRepository } from './professional-credentials.repository.js';
import { PermissionGuard } from './permission.guard.js';
import { SessionGrantsRepository } from './session-grants.repository.js';
import { StepTokenService } from './step-token.service.js';
import { StepUpTokenService } from './step-up-token.service.js';
import { SupportAuditGuard } from './support-audit.guard.js';
import { SupportSessionRepository } from './support-session.repository.js';
import { Totp } from './totp.js';

/**
 * Autenticação e autorização globais (PLANEJAMENTO §5.2, "Autorização por request").
 * A ordem dos APP_GUARD é a ordem de execução: autenticação (401), permissão (403) e então
 * os requisitos extras da permissão (CREDENTIAL_REQUIRED, MFA_REQUIRED, STEP_UP_REQUIRED); por último, o registro
 * das requisições do suporte da plataforma na auditoria.
 */
@Module({
  providers: [
    {
      provide: AccessTokenService,
      inject: [APP_CONFIG, CLOCK],
      useFactory: (config: AppConfig, clock: Clock) =>
        new AccessTokenService(config.jwtPrivateKey, clock),
    },
    {
      provide: StepTokenService,
      inject: [APP_CONFIG, CLOCK],
      useFactory: (config: AppConfig, clock: Clock) =>
        new StepTokenService(config.jwtPrivateKey, clock),
    },
    {
      provide: StepUpTokenService,
      inject: [APP_CONFIG, CLOCK],
      useFactory: (config: AppConfig, clock: Clock) =>
        new StepUpTokenService(config.jwtPrivateKey, clock),
    },
    {
      provide: SecretCipher,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new SecretCipher(config.mfaEncryptionKey),
    },
    { provide: PasswordHasher, useFactory: () => new PasswordHasher() },
    Totp,
    SessionGrantsRepository,
    ProfessionalCredentialsRepository,
    SupportSessionRepository,
    ClinicPortalAccess,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    { provide: APP_GUARD, useClass: PermissionRequirementsGuard },
    { provide: APP_GUARD, useClass: SupportAuditGuard },
  ],
  exports: [
    AccessTokenService,
    StepTokenService,
    StepUpTokenService,
    SecretCipher,
    PasswordHasher,
    Totp,
    ClinicPortalAccess,
  ],
})
export class AuthModule {}
