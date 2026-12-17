import { Inject, Injectable } from '@nestjs/common';
import type { ExamView, UpdateExamRequest } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { ExamNotFoundError } from '../domain/errors.js';
import { EXAM_REPOSITORY, type ExamRepository } from '../domain/ports.js';
import { assertComposition, assertSampleType } from './exam-composition.js';

/** Altera ou desativa exame; `analytes` substitui a composição e revalida as fórmulas. */
@Injectable()
@Mutation({ entity: 'exam', action: 'UPDATE' })
export class UpdateExamUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(EXAM_REPOSITORY) private readonly exams: ExamRepository,
  ) {}

  async execute(id: string, changes: UpdateExamRequest): Promise<ExamView> {
    return await this.uow.run(async (tx, actor) => {
      const atual = await this.exams.find(tx, id, true);
      if (atual === undefined) {
        throw new ExamNotFoundError();
      }
      if (changes.sampleTypeId !== undefined) {
        await assertSampleType(tx, this.exams, changes.sampleTypeId);
      }
      if (changes.analytes !== undefined) {
        await assertComposition(tx, this.exams, changes.analytes);
        await this.exams.replaceAnalytes(tx, actor.tenantId, id, changes.analytes);
      }
      await this.exams.update(tx, id, {
        code: changes.code ?? atual.code,
        name: changes.name ?? atual.name,
        sampleTypeId: changes.sampleTypeId ?? atual.sampleTypeId,
        turnaroundHours: changes.turnaroundHours ?? atual.turnaroundHours,
        urgentFactor: changes.urgentFactor ?? atual.urgentFactor,
        isNotifiable: changes.isNotifiable ?? atual.isNotifiable,
        isActive: changes.isActive ?? atual.isActive,
      });
      const atualizado = await this.exams.find(tx, id, false);
      if (atualizado === undefined) {
        throw new ExamNotFoundError();
      }
      const campos = Object.keys(changes) as (keyof UpdateExamRequest)[];
      await this.audit.record(tx, this, {
        entityId: id,
        oldData: Object.fromEntries(campos.map((c) => [c, atual[c]])),
        newData: Object.fromEntries(campos.map((c) => [c, atualizado[c]])),
      });
      return atualizado;
    });
  }
}
