import { Inject, Injectable } from '@nestjs/common';
import { missingRequired, type WorksheetView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import {
  ResultsIncompleteError,
  ResultsNotEditableError,
  ReviewerNotIndependentError,
} from '../domain/result-errors.js';
import { RESULTS_REPOSITORY, type ResultsRepository } from '../domain/result-ports.js';
import {
  compute,
  enteredValues,
  itemOrNotFound,
  openWorkbench,
  worksheetView,
} from './worksheet.js';

/** Conferência independente (D10, RN-ITEM-04): outra pessoa confere os resultados completos. */
@Injectable()
@Mutation({ entity: 'exam_order_item', action: 'REVIEW' })
export class ReviewResultsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(RESULTS_REPOSITORY) private readonly repo: ResultsRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(itemId: string): Promise<WorksheetView> {
    return await this.uow.run(async (tx, actor) => {
      const item = await itemOrNotFound(this.repo, tx, itemId, true);
      if (item.status !== 'EM_ANALISE') {
        throw new ResultsNotEditableError();
      }
      const w = await openWorkbench(this.repo, tx, item);
      const calculado = await compute(this.repo, tx, w, enteredValues(w), this.clock.now());
      if (missingRequired(w.analytes, calculado.results).length > 0) {
        throw new ResultsIncompleteError();
      }
      if (w.stored.some((r) => r.enteredBy === actor.userId)) {
        throw new ReviewerNotIndependentError();
      }
      await this.repo.setReview(tx, itemId, actor.userId);
      await this.audit.record(tx, this, {
        entityId: itemId,
        oldData: { reviewedBy: item.reviewedBy },
        newData: { reviewedBy: actor.userId },
      });
      return await worksheetView(this.repo, tx, itemId);
    });
  }
}
