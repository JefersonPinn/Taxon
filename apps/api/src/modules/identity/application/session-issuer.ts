import { Inject, Injectable } from '@nestjs/common';
import { AccessTokenService } from '../../../core/auth/access-token.service.js';
import { StepTokenService } from '../../../core/auth/step-token.service.js';
import {
  TOKEN_GENERATOR,
  hashToken,
  type TokenGenerator,
} from '../../../core/crypto/token-generator.js';
import { nextStepAfterAuthentication, type ActiveMembership } from '../domain/login-step.js';
import {
  SESSION_STORE,
  USER_MEMBERSHIPS,
  type SessionStore,
  type UserMembershipDirectory,
} from '../domain/ports.js';

export interface ClientInfo {
  readonly ip: string | undefined;
  readonly userAgent: string | undefined;
}

export interface TenantOption {
  readonly tenantId: string;
  readonly name: string;
  readonly memberType: string;
}

export type AuthResult =
  | {
      readonly step: 'DONE';
      readonly accessToken: string;
      readonly tenantId: string;
      /** Vai no cookie httpOnly, nunca no corpo da resposta. */
      readonly refreshToken: string;
    }
  | { readonly step: 'MFA'; readonly token: string }
  | {
      readonly step: 'SELECT_TENANT';
      readonly token: string;
      readonly tenants: readonly TenantOption[];
    };

/** Decide e executa o desfecho de uma autenticação concluída (senha e, se houver, TOTP). */
@Injectable()
export class SessionIssuer {
  constructor(
    private readonly accessTokens: AccessTokenService,
    private readonly steps: StepTokenService,
    @Inject(USER_MEMBERSHIPS) private readonly memberships: UserMembershipDirectory,
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
  ) {}

  async afterAuthentication(userId: string, client: ClientInfo): Promise<AuthResult> {
    const desfecho = nextStepAfterAuthentication(await this.memberships.listActive(userId));
    if (desfecho.kind === 'ISSUE') {
      return await this.issue(userId, desfecho.membership, client);
    }
    return {
      step: 'SELECT_TENANT',
      token: await this.steps.issue(userId, 'SELECT_TENANT'),
      tenants: desfecho.memberships.map((m) => ({
        tenantId: m.tenantId,
        name: m.tenantName,
        memberType: m.memberType,
      })),
    };
  }

  /** Nova família de sessões no vínculo escolhido. */
  async issue(
    userId: string,
    membership: ActiveMembership,
    client: ClientInfo,
  ): Promise<AuthResult> {
    const refreshToken = this.tokens.opaque();
    await this.sessions.create({
      userId,
      tenantId: membership.tenantId,
      tokenHash: hashToken(refreshToken),
      ip: client.ip,
      userAgent: client.userAgent,
    });
    return {
      step: 'DONE',
      accessToken: await this.accessToken(userId, membership),
      tenantId: membership.tenantId,
      refreshToken,
    };
  }

  async accessToken(userId: string, membership: ActiveMembership): Promise<string> {
    return await this.accessTokens.issue({
      userId,
      tenantId: membership.tenantId,
      membershipId: membership.membershipId,
    });
  }
}
