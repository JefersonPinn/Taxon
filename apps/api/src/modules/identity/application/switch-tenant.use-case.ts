import { Inject, Injectable } from '@nestjs/common';
import type { SwitchTenantRequest } from '@taxon/shared';
import { StepTokenService } from '../../../core/auth/step-token.service.js';
import {
  TOKEN_GENERATOR,
  hashToken,
  type TokenGenerator,
} from '../../../core/crypto/token-generator.js';
import {
  InvalidLoginStepError,
  InvalidRefreshError,
  RefreshReusedError,
} from '../domain/errors.js';
import { chooseMembership } from '../domain/login-step.js';
import {
  SESSION_STORE,
  USER_ACCOUNTS,
  USER_MEMBERSHIPS,
  type SessionStore,
  type UserAccountRepository,
  type UserMembershipDirectory,
} from '../domain/ports.js';
import { SessionIssuer, type AuthResult, type ClientInfo } from './session-issuer.js';

export interface SwitchTenantInput extends SwitchTenantRequest {
  /** Refresh da sessão atual (troca de tenant já autenticado). */
  readonly refreshToken: string | undefined;
}

/**
 * Escolha do laboratório após o login (nova sessão), ou troca já autenticado: continua a
 * mesma família de sessões no novo tenant, com o prazo do login (RN-IDN-02, RN-IDN-07).
 */
@Injectable()
export class SwitchTenantUseCase {
  constructor(
    private readonly steps: StepTokenService,
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    @Inject(USER_MEMBERSHIPS) private readonly memberships: UserMembershipDirectory,
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    private readonly issuer: SessionIssuer,
  ) {}

  async execute(input: SwitchTenantInput, client: ClientInfo): Promise<AuthResult> {
    if (input.selectionToken !== undefined) {
      const userId = await this.steps.verify(input.selectionToken, 'SELECT_TENANT').catch(() => {
        throw new InvalidLoginStepError();
      });
      return await this.issuer.issue(userId, await this.vinculo(userId, input.tenantId), client);
    }
    if (input.refreshToken === undefined) {
      throw new InvalidLoginStepError();
    }
    return await this.continuar(input.refreshToken, input.tenantId);
  }

  private async continuar(refreshToken: string, tenantId: string): Promise<AuthResult> {
    const userId = await this.sessions.ownerOf(hashToken(refreshToken));
    if (userId === undefined) {
      throw new InvalidRefreshError();
    }
    const vinculo = await this.vinculo(userId, tenantId);
    const novo = this.tokens.opaque();
    const troca = await this.sessions.rotate(
      hashToken(refreshToken),
      hashToken(novo),
      vinculo.tenantId,
    );
    switch (troca.status) {
      case 'REUSED':
        throw new RefreshReusedError();
      case 'INVALID':
        throw new InvalidRefreshError();
      case 'OK':
        break;
    }
    return {
      step: 'DONE',
      accessToken: await this.issuer.accessToken(userId, vinculo),
      tenantId: vinculo.tenantId,
      refreshToken: novo,
    };
  }

  private async vinculo(userId: string, tenantId: string) {
    const user = await this.users.findById(userId);
    if (user?.active !== true) {
      throw new InvalidLoginStepError();
    }
    return chooseMembership(await this.memberships.listActive(userId), tenantId);
  }
}
