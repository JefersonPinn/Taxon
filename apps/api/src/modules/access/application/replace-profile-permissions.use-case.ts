import { Inject, Injectable } from '@nestjs/common';
import type { ProfileView, ReplaceProfilePermissionsRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { assertGrantable, assertSameAudience } from '../domain/access-rules.js';
import { ProfileNotFoundError } from '../domain/errors.js';
import {
  MEMBERSHIP_PROFILE_REPOSITORY,
  PROFILE_REPOSITORY,
  type MembershipProfileRepository,
  type ProfileRepository,
} from '../domain/ports.js';
import { granterOf } from './granter.js';

/**
 * Substitui as permissões do perfil. Só as acrescentadas passam pelo RN-PRM-11: manter ou
 * tirar uma permissão não concede nada a ninguém.
 */
@Injectable()
@Mutation({ entity: 'access_profile', action: 'UPDATE' })
export class ReplaceProfilePermissionsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(PROFILE_REPOSITORY) private readonly profiles: ProfileRepository,
    @Inject(MEMBERSHIP_PROFILE_REPOSITORY) private readonly grants: MembershipProfileRepository,
  ) {}

  async execute(id: string, input: ReplaceProfilePermissionsRequest): Promise<ProfileView> {
    return await this.uow.run(async (tx, actor) => {
      const atual = await this.profiles.findForUpdate(tx, id);
      if (atual === undefined) {
        throw new ProfileNotFoundError();
      }
      assertSameAudience(atual.audience, input.permissions);
      const acrescentadas = input.permissions.filter((p) => !atual.permissions.includes(p));
      assertGrantable(await granterOf(this.grants, tx, actor), acrescentadas);
      const atualizado = await this.profiles.replacePermissions(
        tx,
        actor.tenantId,
        id,
        input.permissions,
      );
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { permissions: atual.permissions },
        newData: { permissions: atualizado.permissions },
      });
      return atualizado;
    });
  }
}
