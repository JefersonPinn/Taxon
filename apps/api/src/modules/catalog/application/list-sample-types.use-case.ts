import { Inject, Injectable } from '@nestjs/common';
import type { Page, PageQuery, SampleTypeView } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { SAMPLE_TYPE_REPOSITORY, type SampleTypeRepository } from '../domain/ports.js';

/** Tipos de amostra do tenant, ativos e inativos, para qualquer membro. */
@Injectable()
export class ListSampleTypesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(SAMPLE_TYPE_REPOSITORY) private readonly sampleTypes: SampleTypeRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<SampleTypeView>> {
    return await this.uow.run((tx) => this.sampleTypes.list(tx, page));
  }
}
