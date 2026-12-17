import type { Page, PatientListQuery, PatientView, TutorListQuery } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

/** Tutor como gravado: telefone e e-mail cifrados com a chave própria (`dekEnc`). */
export interface StoredTutor {
  readonly id: string;
  readonly clinicId: string;
  readonly name: string;
  readonly phoneEnc: Buffer | null;
  readonly emailEnc: Buffer | null;
  readonly dekEnc: Buffer | null;
  readonly notes: string | null;
}

export type TutorData = Omit<StoredTutor, 'id' | 'clinicId'>;

export const TUTOR_REPOSITORY = Symbol('TutorRepository');

export interface TutorRepository {
  create(tx: Transaction, tenantId: string, tutor: StoredTutor): Promise<void>;
  find(tx: Transaction, id: string, lock: boolean): Promise<StoredTutor | undefined>;
  update(tx: Transaction, id: string, data: TutorData): Promise<void>;
  list(tx: Transaction, query: TutorListQuery): Promise<Page<StoredTutor>>;
}

export type PatientData = Omit<PatientView, 'id' | 'clinicId'>;

export const PATIENT_REPOSITORY = Symbol('PatientRepository');

export interface PatientRepository {
  create(
    tx: Transaction,
    tenantId: string,
    data: PatientData & { readonly clinicId: string },
  ): Promise<PatientView>;
  find(tx: Transaction, id: string, lock: boolean): Promise<PatientView | undefined>;
  update(tx: Transaction, id: string, data: PatientData): Promise<PatientView>;
  list(tx: Transaction, query: PatientListQuery): Promise<Page<PatientView>>;
  /** Data de hoje no fuso do laboratório (`YYYY-MM-DD`). */
  today(tx: Transaction, tenantId: string): Promise<string>;
}
