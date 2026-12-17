import { Inject, Injectable } from '@nestjs/common';
import type { CredentialView, SuspendCredentialRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from '../domain/ports.js';
import { lockForTransition } from './credential-transition.js';

/**
 * Suspende a credencial (ou recusa uma pendente), com motivo. A checagem de assinatura é a
 * cada request, então o bloqueio vale na hora (PLANEJAMENTO §4.2).
 */
@Injectable()
@Mutation({ entity: 'professional_credential', action: 'SUSPEND' })
export class SuspendCredentialUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
  ) {}

  async execute(id: string, input: SuspendCredentialRequest): Promise<CredentialView> {
    return await this.uow.run(async (tx, actor) => {
      const { view: antes } = await lockForTransition(this.credentials, tx, actor, id, 'SUSPEND');
      const depois = await this.credentials.suspend(tx, id);
      await this.audit.record(tx, this, {
        entityId: id,
        reason: input.reason,
        oldData: { status: antes.status },
        newData: { status: depois.status },
      });
      return depois;
    });
  }
}
