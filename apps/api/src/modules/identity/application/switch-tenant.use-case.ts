import { Inject, Injectable } from '@nestjs/common';
import type { SwitchTenantRequest } from '@taxon/shared';
import { AccessTokenService } from '../../../core/auth/access-token.service.js';
import { StepTokenService } from '../../../core/auth/step-token.service.js';
import { InvalidLoginStepError } from '../domain/errors.js';
import { chooseMembership } from '../domain/login-step.js';
import {
  USER_ACCOUNTS,
  USER_MEMBERSHIPS,
  type UserAccountRepository,
  type UserMembershipDirectory,
} from '../domain/ports.js';
import { SessionIssuer, type AuthResult, type ClientInfo } from './session-issuer.js';

export interface SwitchTenantInput extends SwitchTenantRequest {
  /** Access token atual (troca de tenant já autenticado). */
  readonly bearer: string | undefined;
}

/** Escolha do laboratório após o login, ou troca de tenant já autenticado (RN-IDN-02). */
@Injectable()
export class SwitchTenantUseCase {
  constructor(
    private readonly steps: StepTokenService,
    private readonly accessTokens: AccessTokenService,
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    @Inject(USER_MEMBERSHIPS) private readonly memberships: UserMembershipDirectory,
    private readonly issuer: SessionIssuer,
  ) {}

  async execute(input: SwitchTenantInput, client: ClientInfo): Promise<AuthResult> {
    const userId = await this.quemEsta(input).catch(() => {
      throw new InvalidLoginStepError();
    });
    const user = await this.users.findById(userId);
    if (user?.active !== true) {
      throw new InvalidLoginStepError();
    }
    const vinculo = chooseMembership(await this.memberships.listActive(userId), input.tenantId);
    return await this.issuer.issue(userId, vinculo, client);
  }

  private async quemEsta(input: SwitchTenantInput): Promise<string> {
    if (input.selectionToken !== undefined) {
      return await this.steps.verify(input.selectionToken, 'SELECT_TENANT');
    }
    if (input.bearer !== undefined) {
      return (await this.accessTokens.verify(input.bearer)).userId;
    }
    throw new InvalidLoginStepError();
  }
}
