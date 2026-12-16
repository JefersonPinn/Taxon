import { Inject, Injectable } from '@nestjs/common';
import type { SampleTypeView, UpdateSampleTypeRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { SampleTypeNotFoundError } from '../domain/errors.js';
import { SAMPLE_TYPE_REPOSITORY, type SampleTypeRepository } from '../domain/ports.js';

/** Altera ou desativa tipo de amostra; não há exclusão porque amostras e exames apontam para ele. */
@Injectable()
@Mutation({ entity: 'sample_type', action: 'UPDATE' })
export class UpdateSampleTypeUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(SAMPLE_TYPE_REPOSITORY) private readonly sampleTypes: SampleTypeRepository,
  ) {}

  async execute(id: string, changes: UpdateSampleTypeRequest): Promise<SampleTypeView> {
    return await this.uow.run(async (tx) => {
      const atual = await this.sampleTypes.findForUpdate(tx, id);
      if (atual === undefined) {
        throw new SampleTypeNotFoundError();
      }
      const atualizado = await this.sampleTypes.update(tx, id, {
        name: changes.name ?? atual.name,
        container: changes.container === undefined ? atual.container : changes.container,
        instructions:
          changes.instructions === undefined ? atual.instructions : changes.instructions,
        isActive: changes.isActive ?? atual.isActive,
      });
      const campos = Object.keys(changes) as (keyof UpdateSampleTypeRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizado[c]])),
      });
      return atualizado;
    });
  }
}
