import { Inject, Injectable } from '@nestjs/common';
import type { ProfileView, UpdateProfileRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { assertGrantable } from '../domain/access-rules.js';
import { ProfileNotFoundError } from '../domain/errors.js';
import {
  MEMBERSHIP_PROFILE_REPOSITORY,
  PROFILE_REPOSITORY,
  type MembershipProfileRepository,
  type ProfileRepository,
} from '../domain/ports.js';
import { granterOf } from './granter.js';

/** Renomeia, desativa ou reativa perfil; reativar devolve as permissões a quem o tem (RN-PRM-11). */
@Injectable()
@Mutation({ entity: 'access_profile', action: 'UPDATE' })
export class UpdateProfileUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PROFILE_REPOSITORY) private readonly profiles: ProfileRepository,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async execute(id: string, changes: UpdateProfileRequest): Promise<ProfileView> {
    return await this.uow.run(async (tx, actor) => {
      const atual = await this.profiles.findForUpdate(tx, id);
      if (atual === undefined) {
        throw new ProfileNotFoundError();
      }
      if (changes.isActive === true && !atual.isActive) {
        assertGrantable(await granterOf(this.grants, tx, actor), atual.permissions);
      }
      const atualizado = await this.profiles.update(tx, id, {
        name: changes.name ?? atual.name,
        isActive: changes.isActive ?? atual.isActive,
      });
      const campos = Object.keys(changes) as (keyof UpdateProfileRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizado[c]])),
      });
      return atualizado;
    });
  }
}
