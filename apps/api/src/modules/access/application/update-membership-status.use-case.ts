import { Inject, Injectable } from '@nestjs/common';
import type { MemberView, UpdateMembershipRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { assertGrantable } from '../domain/access-rules.js';
import { MembershipNotFoundError, OwnMembershipLockedError } from '../domain/errors.js';
import {
  MEMBER_REPOSITORY,
  MEMBERSHIP_PROFILE_REPOSITORY,
  type MemberRepository,
  type MembershipProfileRepository,
} from '../domain/ports.js';
import { granterOf } from './granter.js';

/**
 * Desativa ou reativa o vínculo no laboratório; a conta global continua. Reativar devolve os
 * perfis do vínculo, então exige poder concedê-los (RN-PRM-11).
 */
@Injectable()
@Mutation({ entity: 'membership', action: 'UPDATE' })
export class UpdateMembershipStatusUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(MEMBER_REPOSITORY) private readonly members: MemberRepository,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async execute(membershipId: string, input: UpdateMembershipRequest): Promise<MemberView> {
    return await this.uow.run(async (tx, actor) => {
      const vinculo = await this.members.findForUpdate(tx, membershipId);
      if (vinculo === undefined) {
        throw new MembershipNotFoundError();
      }
      if (membershipId === actor.membershipId) {
        throw new OwnMembershipLockedError();
      }
      if (input.status === 'ATIVO' && vinculo.status !== 'ATIVO') {
        const perfis = await this.grants.grantsOf(tx, membershipId);
        assertGrantable(
          await granterOf(this.grants, tx, actor),
          perfis.flatMap((p) => p.permissions),
        );
      }
      const atualizado = await this.members.setStatus(tx, membershipId, input.status);
      await this.audit.record(tx, this, {
        entityId: membershipId,
        oldData: { status: vinculo.status },
        newData: { status: atualizado.status },
      });
      return atualizado;
    });
  }
}
