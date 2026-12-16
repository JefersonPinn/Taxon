import type {
  AnalyteFormula,
  AnalyteView,
  Page,
  PageQuery,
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
