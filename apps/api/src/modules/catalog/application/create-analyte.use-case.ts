import { Inject, Injectable } from '@nestjs/common';
import type { AnalyteView, CreateAnalyteRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { assertOwnFormula } from '../domain/analyte-rules.js';
import { ANALYTE_REPOSITORY, type AnalyteData, type AnalyteRepository } from '../domain/ports.js';

function toData(input: CreateAnalyteRequest): AnalyteData {
  const comum = {
    code: input.code,
    name: input.name,
    methodology: input.methodology ?? null,
    isNotifiable: input.isNotifiable,
    isActive: true,
  };
  switch (input.resultType) {
    case 'NUMERIC':
    case 'CALCULATED':
      return {
        ...comum,
        resultType: input.resultType,
        unit: input.unit ?? null,
        decimals: input.decimals,
        qualitativeOptions: null,
        formula: input.resultType === 'CALCULATED' ? input.formula : null,
      };
    case 'QUALITATIVE':
    case 'TEXT':
      return {
        ...comum,
        resultType: input.resultType,
        unit: null,
        decimals: 0,
        qualitativeOptions: input.resultType === 'QUALITATIVE' ? input.qualitativeOptions : null,
        formula: null,
      };
  }
}

/** Cadastra analito; a fórmula de calculado é validada isoladamente (sintaxe e auto-referência). */
@Injectable()
@Mutation({ entity: 'analyte', action: 'CREATE' })
export class CreateAnalyteUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(ANALYTE_REPOSITORY) private readonly analytes: AnalyteRepository,
  ) {}

  async execute(input: CreateAnalyteRequest): Promise<AnalyteView> {
    const data = toData(input);
    if (data.formula !== null) {
      assertOwnFormula(data.code, data.formula);
    }
    return await this.uow.run(async (tx, actor) => {
      const criado = await this.analytes.create(tx, actor.tenantId, data);
      const { id, ...newData } = criado;
      await this.audit.record(tx, this, { entityId: id, newData });
      return criado;
    });
  }
}
