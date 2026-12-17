import { Inject, Injectable } from '@nestjs/common';
import type { AnalyteView, Page, PageQuery } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ANALYTE_REPOSITORY, type AnalyteRepository } from '../domain/ports.js';

/** Analitos do tenant, ativos e inativos, para qualquer membro. */
@Injectable()
export class ListAnalytesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(ANALYTE_REPOSITORY) private readonly analytes: AnalyteRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<AnalyteView>> {
    return await this.uow.run((tx) => this.analytes.list(tx, page));
  }
}
