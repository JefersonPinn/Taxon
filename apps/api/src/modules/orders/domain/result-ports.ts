import type {
  AnalyteId,
  OrderItemStatus,
  PatientSex,
  RangeStatus,
  ReferenceRange,
  ResultView,
  SpeciesId,
  WorksheetAnalyte,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

export const RESULTS_REPOSITORY = Symbol('ResultsRepository');

/** Item com o escopo do pedido e a configuração de conferência do laboratório. */
export interface ItemContext {
  readonly id: string;
  readonly orderId: string;
  readonly examId: string;
  readonly examName: string;
  readonly status: OrderItemStatus;
  readonly reviewedBy: string | null;
  readonly reviewedAt: Date | null;
  readonly submittedBy: string | null;
  readonly submittedAt: Date | null;
  readonly clinicId: string;
  readonly clinicBranchId: string;
  readonly originLabUnitId: string;
  readonly processingLabUnitId: string;
  readonly independentReviewRequired: boolean;
}

export interface ExamAnalyte extends WorksheetAnalyte {
  readonly name: string;
  readonly unit: string | null;
  readonly methodology: string | null;
  readonly decimals: number;
  readonly section: string | null;
}

export interface StoredResult extends ResultView {
  readonly analyteId: AnalyteId;
}

/** Paciente para a faixa e o snapshot; a idade conta até a coleta mais recente válida. */
export interface PatientFacts {
  readonly speciesId: SpeciesId;
  readonly speciesName: string;
  readonly sex: PatientSex;
  readonly birthDate: string | null;
  readonly birthDateIsEstimated: boolean;
  /** Data local (fuso do laboratório) da coleta da amostra válida mais recente. */
  readonly collectedOn: string | null;
}

export interface ResultWrite {
  readonly analyteId: AnalyteId;
  readonly valueRaw: string;
  readonly valueNumeric: string | null;
  readonly valueOption: string | null;
  readonly valueText: string | null;
  readonly rangeStatus: RangeStatus;
  readonly range: ReferenceRange | null;
  readonly unit: string | null;
  readonly methodology: string | null;
  readonly patientAgeMonths: number | null;
  readonly patientAgeIsEstimated: boolean;
  readonly patientSex: PatientSex;
  readonly species: string;
  readonly enteredBy: string;
}

export interface ResultsRepository {
  item(tx: Transaction, id: string, lock: boolean): Promise<ItemContext | undefined>;
  analytes(tx: Transaction, examId: string): Promise<readonly ExamAnalyte[]>;
  results(tx: Transaction, itemId: string): Promise<readonly StoredResult[]>;
  patient(tx: Transaction, itemId: string): Promise<PatientFacts>;
  ranges(
    tx: Transaction,
    analyteIds: readonly string[],
    speciesId: string,
  ): Promise<readonly ReferenceRange[]>;
  /**
   * Grava o resultado aberto do analito (cria se não houver). `touchEntry` registra nova
   * digitação; sem ele, só o snapshot da faixa muda (recalculado na submissão).
   */
  saveResult(
    tx: Transaction,
    tenantId: string,
    itemId: string,
    write: ResultWrite,
    touchEntry: boolean,
  ): Promise<void>;
  deleteResult(tx: Transaction, itemId: string, analyteId: string): Promise<void>;
  /** Amostras válidas do item ainda não processadas. */
  receivedSamples(
    tx: Transaction,
    itemId: string,
  ): Promise<readonly { readonly id: string; readonly currentLabUnitId: string }[]>;
  markSamplesProcessing(tx: Transaction, sampleIds: readonly string[]): Promise<void>;
  setReview(tx: Transaction, itemId: string, reviewerId: string | null): Promise<void>;
  markSubmitted(tx: Transaction, itemId: string, userId: string): Promise<void>;
  setStatus(tx: Transaction, itemId: string, status: OrderItemStatus): Promise<void>;
}
