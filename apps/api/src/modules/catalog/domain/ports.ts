import type {
  AnalyteFormula,
  AnalyteView,
  ExamAnalyteInput,
  ExamView,
  Page,
  ListReferenceRangesQuery,
  PageQuery,
  ReferenceRangeView,
  ResultType,
  SampleTypeView,
  SpeciesView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

export const SPECIES_REPOSITORY = Symbol('SPECIES_REPOSITORY');

export interface SpeciesData {
  readonly commonName: string;
  readonly scientificName: string | null;
  readonly isActive: boolean;
}

/** Repositório de espécies; o tenant é o da transação (RLS), nunca parâmetro. */
export interface SpeciesRepository {
  /** Lança `SpeciesNameTakenError` se o nome já existir no tenant. */
  create(tx: Transaction, tenantId: string, data: SpeciesData): Promise<SpeciesView>;
  /** Trava a linha (`FOR UPDATE`); `undefined` se não existir no tenant. */
  findForUpdate(tx: Transaction, id: string): Promise<SpeciesView | undefined>;
  /** Lança `SpeciesNameTakenError` se o novo nome já existir no tenant. */
  update(tx: Transaction, id: string, data: SpeciesData): Promise<SpeciesView>;
  list(tx: Transaction, page: PageQuery): Promise<Page<SpeciesView>>;
}

export const ANALYTE_REPOSITORY = Symbol('ANALYTE_REPOSITORY');

export type AnalyteData = Omit<AnalyteView, 'id'>;

/** Repositório de analitos; o tenant é o da transação (RLS), nunca parâmetro. */
export interface AnalyteRepository {
  /** Lança `AnalyteCodeTakenError` se o código já existir no tenant. */
  create(tx: Transaction, tenantId: string, data: AnalyteData): Promise<AnalyteView>;
  /** Trava a linha (`FOR UPDATE`); `undefined` se não existir no tenant. */
  findForUpdate(tx: Transaction, id: string): Promise<AnalyteView | undefined>;
  update(tx: Transaction, id: string, data: AnalyteData): Promise<AnalyteView>;
  list(tx: Transaction, page: PageQuery): Promise<Page<AnalyteView>>;
  /** Para cada exame que contém o analito, código e fórmula de todos os analitos do exame. */
  examFormulasContaining(
    tx: Transaction,
    analyteId: string,
  ): Promise<readonly (readonly AnalyteFormula[])[]>;
}

export const EXAM_REPOSITORY = Symbol('EXAM_REPOSITORY');

export type ExamData = Omit<ExamView, 'id' | 'analytes'>;

export interface ExamAnalyteRef extends AnalyteFormula {
  readonly id: string;
}

/** Repositório de exames e da sua composição; o tenant é o da transação (RLS). */
export interface ExamRepository {
  /** Lança `ExamCodeTakenError` se o código já existir no tenant. Devolve o id. */
  create(tx: Transaction, tenantId: string, data: ExamData): Promise<string>;
  update(tx: Transaction, id: string, data: ExamData): Promise<void>;
  /** Substitui a composição; a posição na lista é a ordem de exibição. */
  replaceAnalytes(
    tx: Transaction,
    tenantId: string,
    examId: string,
    items: readonly ExamAnalyteInput[],
  ): Promise<void>;
  /** `lock` trava a linha do exame (`FOR UPDATE`); `undefined` se não existir no tenant. */
  find(tx: Transaction, id: string, lock: boolean): Promise<ExamView | undefined>;
  list(tx: Transaction, page: PageQuery): Promise<Page<ExamView>>;
  /** Analitos do tenant entre os ids dados, na ordem dos ids; os inexistentes ficam de fora. */
  analytesByIds(tx: Transaction, ids: readonly string[]): Promise<readonly ExamAnalyteRef[]>;
  sampleTypeExists(tx: Transaction, id: string): Promise<boolean>;
}

export const REFERENCE_RANGE_REPOSITORY = Symbol('REFERENCE_RANGE_REPOSITORY');

export type ReferenceRangeData = Omit<ReferenceRangeView, 'id' | 'validFrom' | 'validTo'>;

/**
 * Faixas de referência (PLANEJAMENTO §5 e §9): nunca editadas. Uma faixa nova encerra as que
 * substitui; as vigências usam o relógio do banco.
 */
export interface ReferenceRangeRepository {
  /** Tipo de resultado do analito do tenant; `undefined` se não existir. */
  analyteResultType(tx: Transaction, analyteId: string): Promise<ResultType | undefined>;
  speciesExists(tx: Transaction, speciesId: string): Promise<boolean>;
  /**
   * Encerra, no instante da transação, as faixas abertas do mesmo analito, espécie e sexo cuja
   * idade se sobrepõe à da nova. Devolve os ids encerrados.
   */
  closeOverlapping(tx: Transaction, data: ReferenceRangeData): Promise<readonly string[]>;
  /** Lança `RangeOverlapError` se a EXCLUDE recusar (cadastro concorrente). */
  create(
    tx: Transaction,
    tenantId: string,
    createdBy: string,
    data: ReferenceRangeData,
  ): Promise<ReferenceRangeView>;
  list(tx: Transaction, query: ListReferenceRangesQuery): Promise<Page<ReferenceRangeView>>;
}

export const SAMPLE_TYPE_REPOSITORY = Symbol('SAMPLE_TYPE_REPOSITORY');

export interface SampleTypeData {
  readonly name: string;
  readonly container: string | null;
  readonly instructions: string | null;
  readonly isActive: boolean;
}

/** Repositório de tipos de amostra; o tenant é o da transação (RLS), nunca parâmetro. */
export interface SampleTypeRepository {
  create(tx: Transaction, tenantId: string, data: SampleTypeData): Promise<SampleTypeView>;
  /** Trava a linha (`FOR UPDATE`); `undefined` se não existir no tenant. */
  findForUpdate(tx: Transaction, id: string): Promise<SampleTypeView | undefined>;
  update(tx: Transaction, id: string, data: SampleTypeData): Promise<SampleTypeView>;
  list(tx: Transaction, page: PageQuery): Promise<Page<SampleTypeView>>;
}
