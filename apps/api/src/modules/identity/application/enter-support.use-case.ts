import { Inject, Injectable } from '@nestjs/common';
import type { SupportEnterRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { AccessTokenService } from '../../../core/auth/access-token.service.js';
import { SupportGrantRequiredError } from '../../../core/auth/errors.js';
import { RequestContext } from '../../../core/context/request-context.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CredentialVerifier } from './credential-verifier.js';
import { MfaChecker } from './mfa-checker.js';
import { SUPPORT_GRANTS, type SupportGrantStore } from './support-grants.port.js';

/**
 * Entrada do suporte da plataforma num laboratório: senha + TOTP a cada entrada e
 * concessão vigente. Emite só access token (15 min), sem refresh (RN-IDN-06).
 */
@Injectable()
export class EnterSupportUseCase {
  constructor(
    private readonly credentials: CredentialVerifier,
    private readonly mfa: MfaChecker,
    @Inject(SUPPORT_GRANTS) private readonly grants: SupportGrantStore,
    private readonly accessTokens: AccessTokenService,
    private readonly context: RequestContext,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
  ) {}

  async execute(input: SupportEnterRequest): Promise<{ accessToken: string; tenantId: string }> {
    const user = await this.credentials.verify(input.email, input.password);
    this.mfa.check(user, input.code);
    const supportGrantId = await this.grants.findActive(input.tenantId, user.id);
    if (supportGrantId === undefined) {
      throw new SupportGrantRequiredError();
    }
    const acesso = { userId: user.id, tenantId: input.tenantId, supportGrantId };
    this.context.setActor({ ...acesso, membershipId: null });
    await this.uow.run((tx) => this.audit.recordSupportEvent(tx, 'SUPPORT_ENTER'));
    return { accessToken: await this.accessTokens.issue(acesso), tenantId: input.tenantId };
  }
}
