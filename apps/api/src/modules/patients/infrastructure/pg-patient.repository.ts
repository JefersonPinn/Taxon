import { Inject, Injectable } from '@nestjs/common';
import type { Page, PatientListQuery, PatientSex, PatientView } from '@taxon/shared';
import type { DomainError } from '../../../core/errors/domain-error.js';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import {
  PatientClinicNotFoundError,
  PatientSpeciesNotFoundError,
  PatientTutorNotFoundError,
} from '../domain/errors.js';
import type { PatientData, PatientRepository } from '../domain/ports.js';

interface PatientRow {
  readonly id: string;
  readonly clinic_id: string;
  readonly tutor_id: string | null;
  readonly name: string;
  readonly species_id: string;
  readonly breed: string | null;
  readonly sex: PatientSex;
  readonly neutered: boolean | null;
  readonly birth_date: string | null;
  readonly birth_date_is_estimated: boolean;
  readonly microchip: string | null;
  readonly notes: string | null;
}

const COLUNAS = `id, clinic_id, tutor_id, name, species_id, breed, sex, neutered,
  to_char(birth_date, 'YYYY-MM-DD') AS birth_date, birth_date_is_estimated, microchip, notes`;

const toView = (r: PatientRow): PatientView => ({
  id: r.id,
  clinicId: r.clinic_id,
  tutorId: r.tutor_id,
  name: r.name,
  speciesId: r.species_id,
  breed: r.breed,
  sex: r.sex,
  neutered: r.neutered,
  birthDate: r.birth_date,
  birthDateIsEstimated: r.birth_date_is_estimated,
  microchip: r.microchip,
  notes: r.notes,
});

const unica = (rows: readonly PatientRow[]): PatientView => {
  const row = rows[0];
  if (row === undefined) {
    throw new Error('paciente não retornado pelo banco');
  }
  return toView(row);
};

const ERROS_DE_FK: Readonly<Record<string, () => DomainError>> = {
  patients_clinic_fk: () => new PatientClinicNotFoundError(),
  patients_tutor_fk: () => new PatientTutorNotFoundError(),
  patients_species_fk: () => new PatientSpeciesNotFoundError(),
};

/** Referência inexistente (FK) vira erro de domínio; o resto sobe como está. */
async function gravar(acao: () => Promise<PatientView>): Promise<PatientView> {
  try {
    return await acao();
  } catch (erro) {
    if (
      typeof erro === 'object' &&
      erro !== null &&
      'code' in erro &&
      'constraint' in erro &&
      erro.code === '23503' &&
      typeof erro.constraint === 'string'
    ) {
      const mapeado = ERROS_DE_FK[erro.constraint];
      if (mapeado !== undefined) {
        throw mapeado();
      }
    }
    throw erro;
  }
}

const valores = (d: PatientData) => [
  d.tutorId,
  d.name,
  d.speciesId,
  d.breed,
  d.sex,
  d.neutered,
  d.birthDate,
  d.birthDateIsEstimated,
  d.microchip,
  d.notes,
];

@Injectable()
export class PgPatientRepository implements PatientRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(
    tx: Transaction,
    tenantId: string,
    data: PatientData & { readonly clinicId: string },
  ): Promise<PatientView> {
    return await gravar(async () => {
      const { rows } = await tx.query<PatientRow>(
        `INSERT INTO patients
           (tutor_id, name, species_id, breed, sex, neutered, birth_date,
            birth_date_is_estimated, microchip, notes, tenant_id, id, clinic_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING ${COLUNAS}`,
        [...valores(data), tenantId, this.ids.next(), data.clinicId],
      );
      return unica(rows);
    });
  }

  async find(tx: Transaction, id: string, lock: boolean): Promise<PatientView | undefined> {
    const { rows } = await tx.query<PatientRow>(
      `SELECT ${COLUNAS} FROM patients WHERE id = $1${lock ? ' FOR UPDATE' : ''}`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async update(tx: Transaction, id: string, data: PatientData): Promise<PatientView> {
    return await gravar(async () => {
      const { rows } = await tx.query<PatientRow>(
        `UPDATE patients
            SET tutor_id = $1, name = $2, species_id = $3, breed = $4, sex = $5, neutered = $6,
                birth_date = $7, birth_date_is_estimated = $8, microchip = $9, notes = $10,
                updated_at = now()
          WHERE id = $11
          RETURNING ${COLUNAS}`,
        [...valores(data), id],
      );
      return unica(rows);
    });
  }

  async list(tx: Transaction, query: PatientListQuery): Promise<Page<PatientView>> {
    const { rows } = await tx.query<PatientRow>(
      `SELECT ${COLUNAS} FROM patients
        WHERE ($1::uuid IS NULL OR id > $1::uuid)
          AND ($3::uuid IS NULL OR clinic_id = $3::uuid)
          AND ($4::uuid IS NULL OR tutor_id = $4::uuid)
        ORDER BY id
        LIMIT $2`,
      [query.cursor ?? null, query.limit + 1, query.clinicId ?? null, query.tutorId ?? null],
    );
    const items = rows.slice(0, query.limit).map(toView);
    const temMais = rows.length > query.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  async today(tx: Transaction, tenantId: string): Promise<string> {
    const { rows } = await tx.query<{ hoje: string }>(
      `SELECT to_char((now() AT TIME ZONE timezone)::date, 'YYYY-MM-DD') AS hoje
         FROM tenants WHERE id = $1`,
      [tenantId],
    );
    const hoje = rows[0]?.hoje;
    if (hoje === undefined) {
      throw new Error('laboratório não encontrado');
    }
    return hoje;
  }
}
