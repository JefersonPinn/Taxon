import { Inject, Injectable } from '@nestjs/common';
import type { CredentialView, VerifyCredentialRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CredentialValidityPastError } from '../domain/errors.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from '../domain/ports.js';
import { lockForTransition } from './credential-transition.js';

/**
 * Verifica a credencial, ou renova a validade de uma já verificada; habilita a assinatura
 * de quem tem `report.sign` (PLANEJAMENTO §4.2). Quem e quando vêm do ator e do banco.
 */
@Injectable()
@Mutation({ entity: 'professional_credential', action: 'VERIFY' })
export class VerifyCredentialUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
  ) {}

  async execute(id: string, input: VerifyCredentialRequest): Promise<CredentialView> {
    return await this.uow.run(async (tx, actor) => {
      const { view: antes } = await lockForTransition(this.credentials, tx, actor, id, 'VERIFY');
      const validUntil = input.validUntil ?? null;
      if (validUntil !== null && (await this.credentials.isPast(tx, validUntil))) {
        throw new CredentialValidityPastError();
      }
      const depois = await this.credentials.verify(tx, id, actor.userId, validUntil);
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: { status: antes.status, validUntil: antes.validUntil },
        newData: { status: depois.status, validUntil: depois.validUntil },
      });
      return depois;
    });
  }
}
