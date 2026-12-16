import { Inject, Injectable } from '@nestjs/common';
import {
  TOKEN_GENERATOR,
  hashToken,
  type TokenGenerator,
} from '../../../core/crypto/token-generator.js';
import { InvalidRefreshError, RefreshReusedError } from '../domain/errors.js';
import {
  SESSION_STORE,
  USER_ACCOUNTS,
  USER_MEMBERSHIPS,
  type SessionStore,
  type UserAccountRepository,
  type UserMembershipDirectory,
} from '../domain/ports.js';
import { SessionIssuer, type AuthResult } from './session-issuer.js';

/** Refresh rotativo com detecção de reuso (RN-IDN-03). */
@Injectable()
export class RefreshSessionUseCase {
  constructor(
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    @Inject(USER_MEMBERSHIPS) private readonly memberships: UserMembershipDirectory,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    private readonly issuer: SessionIssuer,
  ) {}

  async execute(refreshToken: string | undefined): Promise<AuthResult> {
    if (refreshToken === undefined) {
      throw new InvalidRefreshError();
    }
    const novo = this.tokens.opaque();
    const troca = await this.sessions.rotate(hashToken(refreshToken), hashToken(novo));
    switch (troca.status) {
      case 'REUSED':
        throw new RefreshReusedError();
      case 'INVALID':
        throw new InvalidRefreshError();
      case 'OK':
        break;
    }
    const user = await this.users.findById(troca.userId);
    const vinculo = (await this.memberships.listActive(troca.userId)).find(
      (m) => m.tenantId === troca.tenantId,
    );
    if (user?.active !== true || vinculo === undefined) {
      await this.sessions.revokeFamily(hashToken(novo));
      throw new InvalidRefreshError();
    }
    return {
      step: 'DONE',
      accessToken: await this.issuer.accessToken(troca.userId, vinculo),
      tenantId: troca.tenantId,
      refreshToken: novo,
    };
  }
}
