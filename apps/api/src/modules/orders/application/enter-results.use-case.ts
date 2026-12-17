import { Inject, Injectable } from '@nestjs/common';
import {
  SAMPLE_MACHINE,
  type AnalyteId,
  type EnterResultsRequest,
  type WorksheetView,
} from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { CLOCK, type Clock } from '../../../core/time/clock.js';
import { StateMachineService } from '../../../core/workflow/state-machine.service.js';
import { ResultEntryInvalidError, ResultsNotEditableError } from '../domain/result-errors.js';
import { RESULTS_REPOSITORY, type ResultsRepository } from '../domain/result-ports.js';
import { sampleScope } from '../domain/sample-scope.js';
import {
  compute,
  enteredValues,
  itemOrNotFound,
  openWorkbench,
  toWrite,
  worksheetView,
} from './worksheet.js';

/**
 * Digitação e correção em análise (RN-RES-01, RN-RES-02): recalcula a bancada, grava só o que
 * mudou com o snapshot da faixa e do paciente, desfaz a conferência se algo mudou e inicia o
 * processamento das amostras recebidas (PLANEJAMENTO §8.3).
 */
@Injectable()
@Mutation({ entity: 'exam_order_item', action: 'ENTER_RESULTS' })
export class EnterResultsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly machine: StateMachineService,
    @Inject(RESULTS_REPOSITORY) private readonly repo: ResultsRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(itemId: string, input: EnterResultsRequest): Promise<WorksheetView> {
    return await this.uow.run(async (tx, actor) => {
      const item = await itemOrNotFound(this.repo, tx, itemId, true);
      if (item.status !== 'EM_ANALISE') {
        throw new ResultsNotEditableError();
      }
      const w = await openWorkbench(this.repo, tx, item);
      const entradas = enteredValues(w);
      for (const { analyteId, value } of input.results) {
        const id = analyteId as AnalyteId;
        if (value === null) {
          entradas.delete(id);
        } else {
          entradas.set(id, value);
        }
      }
      const calculado = await compute(this.repo, tx, w, entradas, this.clock.now());
      const problema = calculado.problems[0];
      if (problema !== undefined) {
        throw new ResultEntryInvalidError(problema.code);
      }

      const antes: Record<string, string | null> = {};
      const depois: Record<string, string | null> = {};
      for (const analito of w.analytes) {
        const anterior = w.stored.find((r) => r.analyteId === analito.id);
        const novo = calculado.results.find((r) => r.analyteId === analito.id);
        if ((anterior?.valueRaw ?? null) === (novo?.valueRaw ?? null)) {
          continue;
        }
        antes[analito.code] = anterior?.valueRaw ?? null;
        depois[analito.code] = novo?.valueRaw ?? null;
        if (novo === undefined) {
          await this.repo.deleteResult(tx, itemId, analito.id);
        } else {
          await this.repo.saveResult(
            tx,
            actor.tenantId,
            itemId,
            toWrite(w, novo, actor.userId),
            true,
          );
        }
      }
      const mudou = Object.keys(depois).length > 0;
      if (mudou && item.reviewedBy !== null) {
        await this.repo.setReview(tx, itemId, null);
      }
      if (calculado.results.length > 0) {
        await this.startProcessing(tx, itemId, item);
      }
      await this.audit.record(tx, this, { entityId: itemId, oldData: antes, newData: depois });
      return await worksheetView(this.repo, tx, itemId);
    });
  }

  /** RECEBIDA → EM_PROCESSAMENTO no primeiro resultado digitado (§8.3). */
  private async startProcessing(
    tx: Parameters<ResultsRepository['receivedSamples']>[0],
    itemId: string,
    order: { readonly clinicId: string; readonly clinicBranchId: string },
  ): Promise<void> {
    const amostras = await this.repo.receivedSamples(tx, itemId);
    for (const amostra of amostras) {
      this.machine.transition(SAMPLE_MACHINE, {
        from: 'RECEBIDA',
        event: 'START_PROCESSING',
        resource: sampleScope(amostra.currentLabUnitId, order),
      });
    }
    await this.repo.markSamplesProcessing(
      tx,
      amostras.map((a) => a.id),
    );
  }
}
