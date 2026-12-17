import { Inject, Injectable } from '@nestjs/common';
import { missingRequired, ORDER_ITEM_MACHINE, type SubmitResultsResponse } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { StateMachineService } from '../../../core/workflow/state-machine.service.js';
import { orderScope } from '../domain/order-scope.js';
import { ResultsIncompleteError, ReviewRequiredError } from '../domain/result-errors.js';
import { RESULTS_REPOSITORY, type ResultsRepository } from '../domain/result-ports.js';
import {
  compute,
  enteredValues,
  itemOrNotFound,
  openWorkbench,
  toWrite,
  worksheetView,
} from './worksheet.js';

/**
 * EM_ANALISE → AGUARDANDO_LIBERACAO (§8.1): exige os obrigatórios (RN-ITEM-03) e, se o
 * laboratório pede, a conferência por outra pessoa (RN-ITEM-04). A faixa é recalculada agora;
 * o que mudou desde a digitação atualiza o snapshot e volta sinalizado (RN-RANGE-11).
 */
@Injectable()
@Mutation({ entity: 'exam_order_item', action: 'SUBMIT' })
export class SubmitResultsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly machine: StateMachineService,
    @Inject(RESULTS_REPOSITORY) private readonly repo: ResultsRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(itemId: string): Promise<SubmitResultsResponse> {
    return await this.uow.run(async (tx, actor) => {
      const item = await itemOrNotFound(this.repo, tx, itemId, true);
      const { to } = this.machine.transition(ORDER_ITEM_MACHINE, {
        from: item.status,
        event: 'SUBMIT',
        resource: orderScope(item),
      });
      const w = await openWorkbench(this.repo, tx, item);
      const calculado = await compute(this.repo, tx, w, enteredValues(w), this.clock.now());
      if (missingRequired(w.analytes, calculado.results).length > 0) {
        throw new ResultsIncompleteError();
      }
      const digitadores = new Set(w.stored.map((r) => r.enteredBy));
      if (
        item.independentReviewRequired &&
        (item.reviewedBy === null || digitadores.has(item.reviewedBy))
      ) {
        throw new ReviewRequiredError();
      }

      const mudaram: string[] = [];
      for (const novo of calculado.results) {
        const anterior = w.stored.find((r) => r.analyteId === novo.analyteId);
        if (anterior === undefined) continue;
        const faixaMudou =
          anterior.referenceRangeId !== (novo.range?.id ?? null) ||
          anterior.rangeStatus !== novo.rangeStatus;
        if (faixaMudou) {
          mudaram.push(novo.analyteId);
          await this.repo.saveResult(
            tx,
            actor.tenantId,
            itemId,
            toWrite(w, novo, anterior.enteredBy),
            false,
          );
        }
      }
      await this.repo.markSubmitted(tx, itemId, actor.userId);
      await this.audit.record(tx, this, {
        entityId: itemId,
        oldData: { status: item.status },
        newData: { status: to, rangeChangedAnalyteIds: mudaram },
      });
      return {
        worksheet: await worksheetView(this.repo, tx, itemId),
        rangeChangedAnalyteIds: mudaram,
      };
    });
  }
}
