import type { ExamAnalyteInput } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { assertExamFormulas } from '../domain/analyte-rules.js';
import { ExamAnalyteUnknownError, ExamSampleTypeUnknownError } from '../domain/errors.js';
import type { ExamRepository } from '../domain/ports.js';

/** Todos os analitos existem no tenant e as fórmulas fecham dentro do exame (RN-FORM-03). */
export async function assertComposition(
  tx: Transaction,
  exams: ExamRepository,
  items: readonly ExamAnalyteInput[],
): Promise<void> {
  const encontrados = await exams.analytesByIds(
    tx,
    items.map((i) => i.analyteId),
  );
  if (encontrados.length !== items.length) {
    throw new ExamAnalyteUnknownError();
  }
  assertExamFormulas(encontrados);
}

export async function assertSampleType(
  tx: Transaction,
  exams: ExamRepository,
  sampleTypeId: string,
): Promise<void> {
  if (!(await exams.sampleTypeExists(tx, sampleTypeId))) {
    throw new ExamSampleTypeUnknownError();
  }
}
