import { Inject, Injectable } from '@nestjs/common';
import type { MfaVerifyRequest } from '@taxon/shared';
import { InvalidStepTokenError, StepTokenService } from '../../../core/auth/step-token.service.js';
import { Totp } from '../../../core/auth/totp.js';
import { SecretCipher } from '../../../core/crypto/secret-cipher.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { InvalidLoginStepError, InvalidMfaCodeError } from '../domain/errors.js';
import { USER_ACCOUNTS, type UserAccountRepository } from '../domain/ports.js';
import { SessionIssuer, type AuthResult, type ClientInfo } from './session-issuer.js';

/** Etapa 2 do login, para quem tem MFA: código do autenticador (PLANEJAMENTO §6.1). */
@Injectable()
export class VerifyMfaUseCase {
  constructor(
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    private readonly steps: StepTokenService,
    private readonly cipher: SecretCipher,
    private readonly totp: Totp,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly issuer: SessionIssuer,
  ) {}

  async execute(input: MfaVerifyRequest, client: ClientInfo): Promise<AuthResult> {
    const userId = await this.steps.verify(input.token, 'MFA').catch((erro: unknown) => {
      throw erro instanceof InvalidStepTokenError ? new InvalidLoginStepError() : erro;
    });
    const user = await this.users.findById(userId);
    if (user === undefined || !user.active || !user.mfaEnabled || user.mfaSecretEnc === null) {
      throw new InvalidLoginStepError();
    }
    const segredo = this.cipher.decrypt(user.mfaSecretEnc, `user:${user.id}`).toString('utf8');
    if (!this.totp.verify(segredo, input.code, this.clock.now())) {
      throw new InvalidMfaCodeError();
    }
    return await this.issuer.afterAuthentication(user.id, client);
  }
}
