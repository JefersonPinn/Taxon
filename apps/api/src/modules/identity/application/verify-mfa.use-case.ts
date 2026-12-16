import { Inject, Injectable } from '@nestjs/common';
import type { MfaVerifyRequest } from '@taxon/shared';
import { InvalidStepTokenError, StepTokenService } from '../../../core/auth/step-token.service.js';
import { InvalidLoginStepError } from '../domain/errors.js';
import { USER_ACCOUNTS, type UserAccountRepository } from '../domain/ports.js';
import { MfaChecker } from './mfa-checker.js';
import { SessionIssuer, type AuthResult, type ClientInfo } from './session-issuer.js';

/** Etapa 2 do login, para quem tem MFA: código do autenticador (PLANEJAMENTO §6.1). */
@Injectable()
export class VerifyMfaUseCase {
  constructor(
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    private readonly steps: StepTokenService,
    private readonly mfa: MfaChecker,
    private readonly issuer: SessionIssuer,
  ) {}

  async execute(input: MfaVerifyRequest, client: ClientInfo): Promise<AuthResult> {
    const userId = await this.steps.verify(input.token, 'MFA').catch((erro: unknown) => {
      throw erro instanceof InvalidStepTokenError ? new InvalidLoginStepError() : erro;
    });
    const user = await this.users.findById(userId);
    // MFA desativado entre as etapas invalida a etapa, em vez de virar MFA_REQUIRED.
    if (user === undefined || !user.active || !user.mfaEnabled) {
      throw new InvalidLoginStepError();
    }
    this.mfa.check(user, input.code);
    return await this.issuer.afterAuthentication(user.id, client);
  }
}
