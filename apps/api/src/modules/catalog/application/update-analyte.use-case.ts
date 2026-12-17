import { Inject, Injectable } from '@nestjs/common';
import type { AnalyteView, UpdateAnalyteRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import {
  assertExamFormulas,
  assertFieldsApplicable,
  assertOwnFormula,
} from '../domain/analyte-rules.js';
import { AnalyteNotFoundError } from '../domain/errors.js';
import { ANALYTE_REPOSITORY, type AnalyteRepository } from '../domain/ports.js';

/**
 * Altera ou desativa analito. Código e tipo são imutáveis; fórmula nova é revalidada em cada
 * exame que usa o analito (PLANEJAMENTO §15, RN-FORM-03).
 */
@Injectable()
@Mutation({ entity: 'analyte', action: 'UPDATE' })
export class UpdateAnalyteUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(ANALYTE_REPOSITORY) private readonly analytes: AnalyteRepository,
  ) {}

  async execute(id: string, changes: UpdateAnalyteRequest): Promise<AnalyteView> {
    return await this.uow.run(async (tx) => {
      const atual = await this.analytes.findForUpdate(tx, id);
      if (atual === undefined) {
        throw new AnalyteNotFoundError();
      }
      assertFieldsApplicable(atual.resultType, changes);
      const { formula } = changes;
      if (formula !== undefined) {
        assertOwnFormula(atual.code, formula);
        for (const exame of await this.analytes.examFormulasContaining(tx, id)) {
          assertExamFormulas(
            exame.map((a) => (a.code === atual.code ? { code: a.code, formula } : a)),
          );
        }
      }
      const atualizado = await this.analytes.update(tx, id, {
        code: atual.code,
        resultType: atual.resultType,
        name: changes.name ?? atual.name,
        unit: changes.unit === undefined ? atual.unit : changes.unit,
        decimals: changes.decimals ?? atual.decimals,
        methodology: changes.methodology === undefined ? atual.methodology : changes.methodology,
        qualitativeOptions: changes.qualitativeOptions ?? atual.qualitativeOptions,
        formula: formula ?? atual.formula,
        isNotifiable: changes.isNotifiable ?? atual.isNotifiable,
        isActive: changes.isActive ?? atual.isActive,
      });
      const campos = Object.keys(changes) as (keyof UpdateAnalyteRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizado[c]])),
      });
      return atualizado;
    });
  }
}
