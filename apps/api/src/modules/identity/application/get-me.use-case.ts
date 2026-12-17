import { Inject, Injectable } from '@nestjs/common';
import type { MeView } from '@taxon/shared';
import type { RequestAuth } from '../../../core/auth/request-auth.js';
import { SessionRequiredError } from '../domain/errors.js';
import {
  USER_ACCOUNTS,
  USER_MEMBERSHIPS,
  type UserAccountRepository,
  type UserMembershipDirectory,
} from '../domain/ports.js';

/** Quem está na sessão: dados do usuário, vínculos e permissões efetivas (PLANEJAMENTO §6). */
@Injectable()
export class GetMeUseCase {
  constructor(
    @Inject(USER_ACCOUNTS) private readonly users: UserAccountRepository,
    @Inject(USER_MEMBERSHIPS) private readonly memberships: UserMembershipDirectory,
  ) {}

  async execute(auth: RequestAuth): Promise<MeView> {
    const [user, vinculos] = await Promise.all([
      this.users.findById(auth.userId),
      this.memberships.listActive(auth.userId),
    ]);
    // O AuthGuard já conferiu o usuário; só falha se ele sumir entre as duas consultas.
    if (user === undefined) {
      throw new SessionRequiredError();
    }
    return {
      user: { id: user.id, name: user.name, email: user.email, mfaEnabled: user.mfaEnabled },
      tenantId: auth.tenantId,
      membershipId: auth.membershipId,
      ...(auth.supportGrantId === undefined ? {} : { supportGrantId: auth.supportGrantId }),
      memberships: vinculos.map(({ tenantId, membershipId, tenantName }) => ({
        tenantId,
        membershipId,
        tenantName,
      })),
      grants: auth.grants,
    };
  }
}
