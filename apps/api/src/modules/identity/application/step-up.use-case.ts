import { Inject, Injectable } from '@nestjs/common';
import type { StepUpRequest } from '@taxon/shared';
import { AccessTokenService, isSupportAccess } from '../../../core/auth/access-token.service.js';
import { StepUpTokenService } from '../../../core/auth/step-up-token.service.js';
import { SessionRequiredError } from '../domain/errors.js';
import { USER_ACCOUNTS, type UserAccountRepository } from '../domain/ports.js';
import { MfaChecker } from './mfa-checker.js';

export interface StepUpInput extends StepUpRequest {
  readonly bearer: string | undefined;
}

/** Reautenticação no ato para assinar ou retificar laudo (RN-IDN-05). */
@Injectable()
export class StepUpUseCase {
  constructor(
    private readonly accessTokens: AccessTokenService,
    private readonly stepUps: StepUpTokenService,
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    private readonly mfa: MfaChecker,
  ) {}

  async execute(input: StepUpInput): Promise<{ stepUpToken: string }> {
    if (input.bearer === undefined) {
      throw new SessionRequiredError();
    }
    const sessao = await this.accessTokens.verify(input.bearer).catch(() => {
      throw new SessionRequiredError();
    });
    // Suporte só lê: nunca assina nem retifica, então não tem step-up.
    if (isSupportAccess(sessao)) {
      throw new SessionRequiredError();
    }
    const user = await this.users.findById(sessao.userId);
    if (user?.active !== true) {
      throw new SessionRequiredError();
    }
    this.mfa.check(user, input.code);
    return { stepUpToken: await this.stepUps.issue(sessao) };
  }
}
