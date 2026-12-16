import { Inject, Injectable } from '@nestjs/common';
import { MfaRequiredError } from '../../../core/auth/errors.js';
import { Totp } from '../../../core/auth/totp.js';
import { SecretCipher } from '../../../core/crypto/secret-cipher.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { InvalidMfaCodeError } from '../domain/errors.js';
import type { UserAccount } from '../domain/ports.js';

/** Confere o código do autenticador contra o segredo cifrado do usuário. */
@Injectable()
export class MfaChecker {
  constructor(
    private readonly cipher: SecretCipher,
    private readonly totp: Totp,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  check(user: UserAccount, code: string): void {
    if (!user.mfaEnabled || user.mfaSecretEnc === null) {
      throw new MfaRequiredError();
    }
    const segredo = this.cipher.decrypt(user.mfaSecretEnc, `user:${user.id}`).toString('utf8');
    if (!this.totp.verify(segredo, code, this.clock.now())) {
      throw new InvalidMfaCodeError();
    }
  }
}
