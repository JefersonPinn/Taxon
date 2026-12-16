import { Inject, Injectable } from '@nestjs/common';
import { PasswordHasher } from '../../../core/auth/password-hasher.js';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../core/crypto/token-generator.js';
import { InvalidCredentialsError } from '../domain/errors.js';
import { USER_ACCOUNTS, type UserAccount, type UserAccountRepository } from '../domain/ports.js';

/** E-mail e senha, com a mesma resposta e o mesmo custo para qualquer falha. */
@Injectable()
export class CredentialVerifier {
  /** Hash fictício: e-mail inexistente custa o mesmo argon2 que um existente. */
  private hashFicticio: Promise<string> | undefined;

  constructor(
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    private readonly hasher: PasswordHasher,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
  ) {}

  async verify(email: string, password: string): Promise<UserAccount> {
    const user = await this.users.findByEmail(email);
    this.hashFicticio ??= this.hasher.hash(this.tokens.opaque());
    const conferiu = await this.hasher.verify(
      user?.passwordHash ?? (await this.hashFicticio),
      password,
    );
    if (user === undefined || !user.active || user.passwordHash === null || !conferiu) {
      throw new InvalidCredentialsError();
    }
    return user;
  }
}
