import { Inject, Injectable } from '@nestjs/common';
import type { InvitationView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { InvitationNotFoundError, InvitationNotPendingError } from '../domain/errors.js';
import { INVITATION_REPOSITORY, type InvitationRepository } from '../domain/ports.js';

/** Revoga convite pendente; o token deixa de valer. */
@Injectable()
@Mutation({ entity: 'user_invitation', action: 'REVOKE' })
export class RevokeInvitationUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository,
  ) {}

  async execute(id: string): Promise<InvitationView> {
    return await this.uow.run(async (tx, actor) => {
      const convite = await this.invitations.findForUpdate(tx, id);
      if (convite === undefined) {
        throw new InvitationNotFoundError();
      }
      if (convite.status !== 'PENDENTE') {
        throw new InvitationNotPendingError();
      }
      const revogado = await this.invitations.revoke(tx, id, actor.userId);
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { status: convite.status },
        newData: { status: revogado.status },
      });
      return revogado;
    });
  }
}
