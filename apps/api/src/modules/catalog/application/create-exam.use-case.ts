import { Inject, Injectable } from '@nestjs/common';
import type { CreateExamRequest, ExamView } from '@taxon/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { Mutation } from '../../../core/audit/mutation.decorator.js';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { EXAM_REPOSITORY, type ExamRepository } from '../domain/ports.js';
import { assertComposition, assertSampleType } from './exam-composition.js';

/** Cadastra exame com a composição ordenada de analitos (RN-CAT-02). */
@Injectable()
@Mutation({ entity: 'exam', action: 'CREATE' })
export class CreateExamUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    @Inject(EXAM_REPOSITORY) private readonly exams: ExamRepository,
  ) {}

  async execute(input: CreateExamRequest): Promise<ExamView> {
    return await this.uow.run(async (tx, actor) => {
      await assertSampleType(tx, this.exams, input.sampleTypeId);
      await assertComposition(tx, this.exams, input.analytes);
      const id = await this.exams.create(tx, actor.tenantId, {
        code: input.code,
        name: input.name,
        sampleTypeId: input.sampleTypeId,
        turnaroundHours: input.turnaroundHours,
        urgentFactor: input.urgentFactor,
        isNotifiable: input.isNotifiable,
        isActive: true,
      });
      await this.exams.replaceAnalytes(tx, actor.tenantId, id, input.analytes);
      const criado = await this.exams.find(tx, id, false);
      if (criado === undefined) {
        throw new Error('exame não encontrado logo após o cadastro');
      }
      const { id: entityId, ...newData } = criado;
      await this.audit.record(tx, this, { entityId, newData });
      return criado;
    });
  }
}
