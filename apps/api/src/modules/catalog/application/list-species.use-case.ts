import { Inject, Injectable } from '@nestjs/common';
import type { Page, PageQuery, SpeciesView } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { SPECIES_REPOSITORY, type SpeciesRepository } from '../domain/ports.js';

/** Espécies do tenant, ativas e inativas, para qualquer membro (catálogo é leitura comum). */
@Injectable()
export class ListSpeciesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(SPECIES_REPOSITORY) private readonly species: SpeciesRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<SpeciesView>> {
    return await this.uow.run((tx) => this.species.list(tx, page));
  }
}
