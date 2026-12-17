import { Inject, Injectable } from '@nestjs/common';
import type { ListReferenceRangesQuery, Page, ReferenceRangeView } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { REFERENCE_RANGE_REPOSITORY, type ReferenceRangeRepository } from '../domain/ports.js';

/** Faixas do tenant, vigentes e encerradas, para qualquer membro. */
@Injectable()
export class ListReferenceRangesUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(REFERENCE_RANGE_REPOSITORY) private readonly ranges: ReferenceRangeRepository,
  ) {}

  async execute(query: ListReferenceRangesQuery): Promise<Page<ReferenceRangeView>> {
    return await this.uow.run((tx) => this.ranges.list(tx, query));
  }
}
