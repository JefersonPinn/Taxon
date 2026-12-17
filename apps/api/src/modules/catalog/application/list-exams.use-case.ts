import { Inject, Injectable } from '@nestjs/common';
import type { ExamView, Page, PageQuery } from '@taxon/shared';
import { UnitOfWork } from '../../../core/db/unit-of-work.js';
import { EXAM_REPOSITORY, type ExamRepository } from '../domain/ports.js';

/** Exames do tenant com a composição ordenada, para qualquer membro. */
@Injectable()
export class ListExamsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    @Inject(EXAM_REPOSITORY) private readonly exams: ExamRepository,
  ) {}

  async execute(page: PageQuery): Promise<Page<ExamView>> {
    return await this.uow.run((tx) => this.exams.list(tx, page));
  }
}
