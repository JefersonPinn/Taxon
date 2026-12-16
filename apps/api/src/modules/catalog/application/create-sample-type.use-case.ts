import { Inject, Injectable } from '@nestjs/common';
import type { CreateSampleTypeRequest, SampleTypeView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { SAMPLE_TYPE_REPOSITORY, type SampleTypeRepository } from '../domain/ports.js';

/** Cadastra tipo de amostra no tenant de quem chama. */
@Injectable()
@Mutation({ entity: 'sample_type', action: 'CREATE' })
export class CreateSampleTypeUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(SAMPLE_TYPE_REPOSITORY) private readonly sampleTypes: SampleTypeRepository,
  ) {}

  async execute(input: CreateSampleTypeRequest): Promise<SampleTypeView> {
    return await this.uow.run(async (tx, actor) => {
      const criado = await this.sampleTypes.create(tx, actor.tenantId, {
        name: input.name,
        container: input.container ?? null,
        instructions: input.instructions ?? null,
        isActive: true,
      });
      const { id, ...newData } = criado;
      await this.audit.record(tx, this, { entityId: id, newData });
      return criado;
    });
  }
}
