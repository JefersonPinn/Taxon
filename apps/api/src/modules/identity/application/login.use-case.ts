import { Inject, Injectable } from '@nestjs/common';
import type { LoginRequest } from '@taxon/shared';
import { PasswordHasher } from '../../../core/auth/password-hasher.js';
import { StepTokenService } from '../../../core/auth/step-token.service.js';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../core/crypto/token-generator.js';
import { InvalidCredentialsError } from '../domain/errors.js';
import { USER_ACCOUNTS, type UserAccountRepository } from '../domain/ports.js';
import { SessionIssuer, type AuthResult, type ClientInfo } from './session-issuer.js';

/** Etapa 1 do login: e-mail e senha (PLANEJAMENTO §6.1). */
@Injectable()
export class LoginUseCase {
  /** Hash fictício: e-mail inexistente custa o mesmo argon2 que um existente. */
  private hashFicticio: Promise<string> | undefined;

  constructor(
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    private readonly hasher: PasswordHasher,
    private readonly steps: StepTokenService,
    private readonly issuer: SessionIssuer,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
  ) {}

  async execute(input: LoginRequest, client: ClientInfo): Promise<AuthResult> {
    const user = await this.users.findByEmail(input.email);
    this.hashFicticio ??= this.hasher.hash(this.tokens.opaque());
    const conferiu = await this.hasher.verify(
      user?.passwordHash ?? (await this.hashFicticio),
      input.password,
    );
    if (user === undefined || !user.active || user.passwordHash === null || !conferiu) {
      throw new InvalidCredentialsError();
    }
    if (user.mfaEnabled) {
      return { step: 'MFA', token: await this.steps.issue(user.id, 'MFA') };
    }
    return await this.issuer.afterAuthentication(user.id, client);
  }
}
