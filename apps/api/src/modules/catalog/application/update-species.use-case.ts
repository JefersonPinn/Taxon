import { Inject, Injectable } from '@nestjs/common';
import type { SpeciesView, UpdateSpeciesRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { SpeciesNotFoundError } from '../domain/errors.js';
import { SPECIES_REPOSITORY, type SpeciesRepository } from '../domain/ports.js';

/** Altera ou desativa espécie; não há exclusão porque o histórico aponta para ela. */
@Injectable()
@Mutation({ entity: 'species', action: 'UPDATE' })
export class UpdateSpeciesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(SPECIES_REPOSITORY) private readonly species: SpeciesRepository,
  ) {}

  async execute(id: string, changes: UpdateSpeciesRequest): Promise<SpeciesView> {
    return await this.uow.run(async (tx) => {
      const atual = await this.species.findForUpdate(tx, id);
      if (atual === undefined) {
        throw new SpeciesNotFoundError();
      }
      const atualizada = await this.species.update(tx, id, {
        commonName: changes.commonName ?? atual.commonName,
        scientificName:
          changes.scientificName === undefined ? atual.scientificName : changes.scientificName,
        isActive: changes.isActive ?? atual.isActive,
      });
      const campos = Object.keys(changes) as (keyof UpdateSpeciesRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizada[c]])),
      });
      return atualizada;
    });
  }
}
