import { Inject, Injectable } from '@nestjs/common';
import type { CreateReferenceRangeRequest, ReferenceRangeView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import {
  RangeAnalyteNotNumericError,
  RangeAnalyteUnknownError,
  RangeSpeciesUnknownError,
} from '../domain/errors.js';
import {
  REFERENCE_RANGE_REPOSITORY,
  type ReferenceRangeData,
  type ReferenceRangeRepository,
} from '../domain/ports.js';

/**
 * Cadastra faixa nova e encerra, no mesmo instante, as que ela substitui (RN-RANGE-10). Faixa
 * nunca é editada nem tem início retroativo, para não mudar a classificação já emitida.
 */
@Injectable()
@Mutation({ entity: 'reference_range', action: 'CREATE' })
export class CreateReferenceRangeUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(REFERENCE_RANGE_REPOSITORY) private readonly ranges: ReferenceRangeRepository,
  ) {}

  async execute(input: CreateReferenceRangeRequest): Promise<ReferenceRangeView> {
    const data: ReferenceRangeData = {
      analyteId: input.analyteId,
      speciesId: input.speciesId,
      sex: input.sex,
      minAgeMonths: input.minAgeMonths ?? null,
      maxAgeMonths: input.maxAgeMonths ?? null,
      criticalMin: input.criticalMin ?? null,
      optimalMin: input.optimalMin ?? null,
      optimalMax: input.optimalMax ?? null,
      criticalMax: input.criticalMax ?? null,
      referenceText: input.referenceText ?? null,
    };
    return await this.uow.run(async (tx, actor) => {
      const tipo = await this.ranges.analyteResultType(tx, data.analyteId);
      if (tipo === undefined) {
        throw new RangeAnalyteUnknownError();
      }
      if (tipo !== 'NUMERIC' && tipo !== 'CALCULATED') {
        throw new RangeAnalyteNotNumericError();
      }
      if (!(await this.ranges.speciesExists(tx, data.speciesId))) {
        throw new RangeSpeciesUnknownError();
      }
      const closedRangeIds = await this.ranges.closeOverlapping(tx, data);
      const criada = await this.ranges.create(tx, actor.tenantId, actor.userId, data);
      const { id, ...newData } = criada;
      await this.audit.record(tx, this, { entityId: id, newData: { ...newData, closedRangeIds } });
      return criada;
    });
  }
}
