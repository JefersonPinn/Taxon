import { Inject, Injectable } from '@nestjs/common';
import { hashToken } from '../../../core/crypto/token-generator.js';
import { SESSION_STORE, type SessionStore } from '../domain/ports.js';

@Injectable()
export class LogoutUseCase {
  constructor(@Inject(SESSION_STORE) private readonly sessions: SessionStore) {}

  async execute(refreshToken: string | undefined): Promise<void> {
    if (refreshToken !== undefined) {
      await this.sessions.revokeFamily(hashToken(refreshToken));
    }
  }
}
