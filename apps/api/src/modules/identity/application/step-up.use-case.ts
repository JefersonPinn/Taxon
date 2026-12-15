import { Inject, Injectable } from '@nestjs/common';
import type { StepUpRequest } from '@taxon/shared';
import { AccessTokenService } from '../../../core/auth/access-token.service.js';
import { MfaRequiredError } from '../../../core/auth/errors.js';
import { StepUpTokenService } from '../../../core/auth/step-up-token.service.js';
import { Totp } from '../../../core/auth/totp.js';
import { SecretCipher } from '../../../core/crypto/secret-cipher.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { InvalidMfaCodeError, SessionRequiredError } from '../domain/errors.js';
import { USER_ACCOUNTS, type UserAccountRepository } from '../domain/ports.js';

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
    private readonly cipher: SecretCipher,
    private readonly totp: Totp,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: StepUpInput): Promise<{ stepUpToken: string }> {
    if (input.bearer === undefined) {
      throw new SessionRequiredError();
    }
    const sessao = await this.accessTokens.verify(input.bearer).catch(() => {
      throw new SessionRequiredError();
    });
    const user = await this.users.findById(sessao.userId);
    if (user?.active !== true) {
      throw new SessionRequiredError();
    }
    if (!user.mfaEnabled || user.mfaSecretEnc === null) {
      throw new MfaRequiredError();
    }
    const segredo = this.cipher.decrypt(user.mfaSecretEnc, `user:${user.id}`).toString('utf8');
    if (!this.totp.verify(segredo, input.code, this.clock.now())) {
      throw new InvalidMfaCodeError();
    }
    return { stepUpToken: await this.stepUps.issue(sessao) };
  }
}
