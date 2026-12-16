import { Inject, Injectable } from '@nestjs/common';
import type { CreateSpeciesRequest, SpeciesView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { SPECIES_REPOSITORY, type SpeciesRepository } from '../domain/ports.js';

/** Cadastra espécie no tenant de quem chama (RN-CAT-01). */
@Injectable()
@Mutation({ entity: 'species', action: 'CREATE' })
export class CreateSpeciesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(SPECIES_REPOSITORY) private readonly species: SpeciesRepository,
  ) {}

  async execute(input: CreateSpeciesRequest): Promise<SpeciesView> {
    return await this.uow.run(async (tx, actor) => {
      const criada = await this.species.create(tx, actor.tenantId, {
        commonName: input.commonName,
        scientificName: input.scientificName ?? null,
        isActive: true,
      });
      const { id, ...newData } = criada;
      await this.audit.record(tx, this, { entityId: id, newData });
      return criada;
    });
  }
}
