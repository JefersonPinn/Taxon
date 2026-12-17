import { Inject, Injectable } from '@nestjs/common';
import type { WorksheetView } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { RESULTS_REPOSITORY, type ResultsRepository } from '../domain/result-ports.js';
import { worksheetView } from './worksheet.js';

@Injectable()
export class ReadWorksheetUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(RESULTS_REPOSITORY) private readonly repo: ResultsRepository,
  ) {}

  async execute(itemId: string): Promise<WorksheetView> {
    return await this.uow.run((tx) => worksheetView(this.repo, tx, itemId));
  }
}
