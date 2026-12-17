import { Inject, Injectable } from '@nestjs/common';
import type { LabUnitView, Page, PageQuery } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { LAB_UNIT_REPOSITORY, type LabUnitRepository } from '../domain/ports.js';

/** Unidades do tenant, ativas e inativas. */
@Injectable()
export class ListLabUnitsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(LAB_UNIT_REPOSITORY) private readonly units: LabUnitRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<LabUnitView>> {
    return await this.uow.run((tx) => this.units.list(tx, page));
  }
}
