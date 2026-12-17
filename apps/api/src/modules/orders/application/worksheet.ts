import {
  ageInMonths,
  computeResults,
  type AnalyteId,
  type ComputedResult,
  type ComputedWorksheet,
  type ResultView,
  type WorksheetView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { OrderItemNotFoundError } from '../domain/result-errors.js';
import type {
  ExamAnalyte,
  ItemContext,
  PatientFacts,
  ResultsRepository,
  ResultWrite,
  StoredResult,
} from '../domain/result-ports.js';

/** Tudo que a bancada de um item precisa para calcular e gravar. */
export interface Workbench {
  readonly item: ItemContext;
  readonly analytes: readonly ExamAnalyte[];
  readonly stored: readonly StoredResult[];
  readonly patient: PatientFacts;
  readonly ageMonths: number | null;
}

export async function itemOrNotFound(
  repo: ResultsRepository,
  tx: Transaction,
  id: string,
  lock: boolean,
): Promise<ItemContext> {
  const item = await repo.item(tx, id, lock);
  if (item === undefined) {
    throw new OrderItemNotFoundError();
  }
  return item;
}

export async function openWorkbench(
  repo: ResultsRepository,
  tx: Transaction,
  item: ItemContext,
): Promise<Workbench> {
  const analytes = await repo.analytes(tx, item.examId);
  const patient = await repo.patient(tx, item.id);
  const ageMonths =
    patient.birthDate === null || patient.collectedOn === null
      ? null
      : ageInMonths(patient.birthDate, patient.collectedOn);
  return { item, analytes, stored: await repo.results(tx, item.id), patient, ageMonths };
}

/** Valores digitados hoje (os calculados saem da fórmula). */
export function enteredValues(w: Workbench): Map<AnalyteId, string> {
  return new Map(
    w.stored
      .filter((r) => w.analytes.some((a) => a.id === r.analyteId && a.resultType !== 'CALCULATED'))
      .map((r) => [r.analyteId, r.valueRaw]),
  );
}

export async function compute(
  repo: ResultsRepository,
  tx: Transaction,
  w: Workbench,
  entries: ReadonlyMap<AnalyteId, string>,
  at: Date,
): Promise<ComputedWorksheet> {
  const ranges = await repo.ranges(
    tx,
    w.analytes.map((a) => a.id),
    w.patient.speciesId,
  );
  return computeResults(w.analytes, entries, ranges, {
    speciesId: w.patient.speciesId,
    sex: w.patient.sex,
    ageMonths: w.ageMonths,
    at,
  });
}

/** Snapshot do resultado (RN-RES-01, RN-PAT-03): analito, faixa e paciente na coleta. */
export function toWrite(w: Workbench, r: ComputedResult, enteredBy: string): ResultWrite {
  const analito = w.analytes.find((a) => a.id === r.analyteId);
  return {
    analyteId: r.analyteId,
    valueRaw: r.valueRaw,
    valueNumeric: r.valueNumeric,
    valueOption: r.valueOption,
    valueText: r.valueText,
    rangeStatus: r.rangeStatus,
    range: r.range,
    unit: analito?.unit ?? null,
    methodology: analito?.methodology ?? null,
    patientAgeMonths: w.ageMonths,
    patientAgeIsEstimated: w.patient.birthDateIsEstimated,
    patientSex: w.patient.sex,
    species: w.patient.speciesName,
    enteredBy,
  };
}

function semAnalito(r: StoredResult): ResultView {
  const view: ResultView & { analyteId?: string } = { ...r };
  delete view.analyteId;
  return view;
}

export async function worksheetView(
  repo: ResultsRepository,
  tx: Transaction,
  itemId: string,
): Promise<WorksheetView> {
  const item = await itemOrNotFound(repo, tx, itemId, false);
  const analytes = await repo.analytes(tx, item.examId);
  const stored = await repo.results(tx, item.id);
  return {
    itemId: item.id,
    orderId: item.orderId,
    examName: item.examName,
    status: item.status,
    independentReviewRequired: item.independentReviewRequired,
    reviewedBy: item.reviewedBy,
    reviewedAt: item.reviewedAt?.toISOString() ?? null,
    submittedBy: item.submittedBy,
    submittedAt: item.submittedAt?.toISOString() ?? null,
    analytes: analytes.map((a) => {
      const resultado = stored.find((r) => r.analyteId === a.id);
      return {
        analyteId: a.id,
        code: a.code,
        name: a.name,
        unit: a.unit,
        resultType: a.resultType,
        decimals: a.decimals,
        qualitativeOptions: a.qualitativeOptions,
        isRequired: a.isRequired,
        section: a.section,
        result: resultado === undefined ? null : semAnalito(resultado),
      };
    }),
  };
}
