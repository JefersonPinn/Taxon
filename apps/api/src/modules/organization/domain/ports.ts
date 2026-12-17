import type { ClinicBranchView, ClinicView, LabUnitView, Page, PageQuery } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

export const LAB_UNIT_REPOSITORY = Symbol('LAB_UNIT_REPOSITORY');

export type LabUnitData = Omit<LabUnitView, 'id'>;

/** Repositório de unidades; o tenant é o da transação (RLS), nunca parâmetro de busca. */
export interface LabUnitRepository {
  /** Lança `LabUnitCodeTakenError` se o código já existir no tenant. */
  create(tx: Transaction, tenantId: string, data: LabUnitData): Promise<LabUnitView>;
  /** Trava a linha (`FOR UPDATE`); `undefined` se não existir no tenant. */
  findForUpdate(tx: Transaction, id: string): Promise<LabUnitView | undefined>;
  /** Altera tudo menos o código, que é imutável. */
  update(tx: Transaction, id: string, data: Omit<LabUnitData, 'code'>): Promise<LabUnitView>;
  list(tx: Transaction, page: PageQuery): Promise<Page<LabUnitView>>;
}

export const CLINIC_REPOSITORY = Symbol('CLINIC_REPOSITORY');

export type ClinicData = Omit<ClinicView, 'id'>;

/** Repositório de clínicas; o tenant é o da transação (RLS). */
export interface ClinicRepository {
  create(tx: Transaction, tenantId: string, data: ClinicData): Promise<ClinicView>;
  /** Trava a linha (`FOR UPDATE`); `undefined` se não existir no tenant. */
  findForUpdate(tx: Transaction, id: string): Promise<ClinicView | undefined>;
  exists(tx: Transaction, id: string): Promise<boolean>;
  update(tx: Transaction, id: string, data: ClinicData): Promise<ClinicView>;
  list(tx: Transaction, page: PageQuery): Promise<Page<ClinicView>>;
}

export const CLINIC_BRANCH_REPOSITORY = Symbol('CLINIC_BRANCH_REPOSITORY');

export type ClinicBranchData = Omit<ClinicBranchView, 'id' | 'clinicId'>;

/** Repositório de filiais; toda busca é pela clínica dona, que não muda. */
export interface ClinicBranchRepository {
  create(
    tx: Transaction,
    tenantId: string,
    clinicId: string,
    data: ClinicBranchData,
  ): Promise<ClinicBranchView>;
  /** Trava a linha; `undefined` se não existir no tenant ou for de outra clínica. */
  findForUpdate(
    tx: Transaction,
    clinicId: string,
    id: string,
  ): Promise<ClinicBranchView | undefined>;
  update(tx: Transaction, id: string, data: ClinicBranchData): Promise<ClinicBranchView>;
  list(tx: Transaction, clinicId: string, page: PageQuery): Promise<Page<ClinicBranchView>>;
}
