import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import {
  MembershipNotFoundError,
  MembershipProfileNotFoundError,
  OwnProfilesLockedError,
} from '../domain/errors.js';
import {
  MEMBERSHIP_PROFILE_REPOSITORY,
  type MembershipProfileRepository,
} from '../domain/ports.js';

/** Tira um perfil do vínculo; vale já na próxima requisição de quem o tinha. */
@Injectable()
@Mutation({ entity: 'membership_profile', action: 'DELETE' })
export class RemoveProfileAssignmentUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async execute(membershipId: string, id: string): Promise<void> {
    await this.uow.run(async (tx, actor) => {
      if ((await this.grants.memberType(tx, membershipId)) === undefined) {
        throw new MembershipNotFoundError();
      }
      if (membershipId === actor.membershipId) {
        throw new OwnProfilesLockedError();
      }
      const atual = await this.grants.findForUpdate(tx, membershipId, id);
      if (atual === undefined) {
        throw new MembershipProfileNotFoundError();
      }
      await this.grants.delete(tx, id);
      const { id: entityId, ...oldData } = atual;
      await this.audit.record(tx, this, { entityId, oldData: { membershipId, ...oldData } });
    });
  }
}
