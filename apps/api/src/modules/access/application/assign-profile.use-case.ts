import { Inject, Injectable } from '@nestjs/common';
import type { AssignProfileRequest, MembershipProfileView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { assertAssignable, assertGrantable } from '../domain/access-rules.js';
import {
  AssignmentProfileNotFoundError,
  MembershipNotFoundError,
  OwnProfilesLockedError,
  ProfileAlreadyAssignedError,
} from '../domain/errors.js';
import {
  MEMBERSHIP_PROFILE_REPOSITORY,
  PROFILE_REPOSITORY,
  type MembershipProfileRepository,
  type ProfileRepository,
} from '../domain/ports.js';
import { granterOf } from './granter.js';

/** Atribui perfil a um vínculo, num escopo (PLANEJAMENTO §6.2; RN-PRM-05, RN-PRM-11). */
@Injectable()
@Mutation({ entity: 'membership_profile', action: 'CREATE' })
export class AssignProfileUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PROFILE_REPOSITORY) private readonly profiles: ProfileRepository,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async execute(membershipId: string, input: AssignProfileRequest): Promise<MembershipProfileView> {
    return await this.uow.run(async (tx, actor) => {
      const memberType = await this.grants.memberType(tx, membershipId);
      if (memberType === undefined) {
        throw new MembershipNotFoundError();
      }
      if (membershipId === actor.membershipId) {
        throw new OwnProfilesLockedError();
      }
      const perfil = await this.profiles.findForUpdate(tx, input.profileId);
      if (perfil === undefined) {
        throw new AssignmentProfileNotFoundError();
      }
      assertAssignable(memberType, perfil, input.scopeType);
      assertGrantable(await granterOf(this.grants, tx, actor), perfil.permissions);
      if (await this.grants.isAssigned(tx, membershipId, input)) {
        throw new ProfileAlreadyAssignedError();
      }
      const criada = await this.grants.create(tx, actor.tenantId, membershipId, input);
      const { id: entityId, ...newData } = criada;
      await this.audit.record(tx, this, { entityId, newData: { membershipId, ...newData } });
      return criada;
    });
  }
}
