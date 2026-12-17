import { Inject, Injectable } from '@nestjs/common';
import type { CreateProfileRequest, ProfileView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { assertGrantable, assertSameAudience } from '../domain/access-rules.js';
import {
  MEMBERSHIP_PROFILE_REPOSITORY,
  PROFILE_REPOSITORY,
  type MembershipProfileRepository,
  type ProfileRepository,
} from '../domain/ports.js';
import { granterOf } from './granter.js';

/** Cria perfil de acesso; só com permissões que quem cria já tem (RN-PRM-05, RN-PRM-11). */
@Injectable()
@Mutation({ entity: 'access_profile', action: 'CREATE' })
export class CreateProfileUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PROFILE_REPOSITORY) private readonly profiles: ProfileRepository,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async execute(input: CreateProfileRequest): Promise<ProfileView> {
    assertSameAudience(input.audience, input.permissions);
    return await this.uow.run(async (tx, actor) => {
      assertGrantable(await granterOf(this.grants, tx, actor), input.permissions);
      const criado = await this.profiles.create(tx, actor.tenantId, input);
      const { id: entityId, ...newData } = criado;
      await this.audit.record(tx, this, { entityId, newData });
      return criado;
    });
  }
}
