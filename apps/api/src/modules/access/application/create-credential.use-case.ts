import { Inject, Injectable } from '@nestjs/common';
import type { CreateCredentialRequest, CredentialView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CredentialMembershipNotFoundError } from '../domain/errors.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from '../domain/ports.js';

/** Cadastra a credencial de um usuário do laboratório; ela nasce PENDENTE (RN-PRM-12). */
@Injectable()
@Mutation({ entity: 'professional_credential', action: 'CREATE' })
export class CreateCredentialUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
  ) {}

  async execute(input: CreateCredentialRequest): Promise<CredentialView> {
    return await this.uow.run(async (tx, actor) => {
      const userId = await this.credentials.userOfMembership(tx, input.membershipId);
      if (userId === undefined) {
        throw new CredentialMembershipNotFoundError();
      }
      const criada = await this.credentials.create(tx, actor.tenantId, {
        userId,
        council: input.council,
        uf: input.uf,
        number: input.number,
        title: input.title ?? null,
      });
      const { id: entityId, ...newData } = criada;
      await this.audit.record(tx, this, { entityId, newData });
      return criada;
    });
  }
}
