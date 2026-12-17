import { Injectable } from '@nestjs/common';
import type { Page, TutorListQuery } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { TutorClinicNotFoundError } from '../domain/errors.js';
import type { StoredTutor, TutorData, TutorRepository } from '../domain/ports.js';

interface TutorRow {
  readonly id: string;
  readonly clinic_id: string;
  readonly name: string;
  readonly phone_enc: Buffer | null;
  readonly email_enc: Buffer | null;
  readonly dek_enc: Buffer | null;
  readonly notes: string | null;
}

const COLUNAS = 'id, clinic_id, name, phone_enc, email_enc, dek_enc, notes';

const toStored = (r: TutorRow): StoredTutor => ({
  id: r.id,
  clinicId: r.clinic_id,
  name: r.name,
  phoneEnc: r.phone_enc,
  emailEnc: r.email_enc,
  dekEnc: r.dek_enc,
  notes: r.notes,
});

const clinicaInexistente = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23503' &&
  erro.constraint === 'tutors_clinic_fk';

@Injectable()
export class PgTutorRepository implements TutorRepository {
  async create(tx: Transaction, tenantId: string, t: StoredTutor): Promise<void> {
    try {
      await tx.query(
        `INSERT INTO tutors (tenant_id, id, clinic_id, name, phone_enc, email_enc, dek_enc, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [tenantId, t.id, t.clinicId, t.name, t.phoneEnc, t.emailEnc, t.dekEnc, t.notes],
      );
    } catch (erro) {
      throw clinicaInexistente(erro) ? new TutorClinicNotFoundError() : erro;
    }
  }

  async find(tx: Transaction, id: string, lock: boolean): Promise<StoredTutor | undefined> {
    const { rows } = await tx.query<TutorRow>(
      `SELECT ${COLUNAS} FROM tutors WHERE id = $1${lock ? ' FOR UPDATE' : ''}`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toStored(row);
  }

  async update(tx: Transaction, id: string, d: TutorData): Promise<void> {
    await tx.query(
      `UPDATE tutors
          SET name = $2, phone_enc = $3, email_enc = $4, dek_enc = $5, notes = $6,
              updated_at = now()
        WHERE id = $1`,
      [id, d.name, d.phoneEnc, d.emailEnc, d.dekEnc, d.notes],
    );
  }

  async list(tx: Transaction, query: TutorListQuery): Promise<Page<StoredTutor>> {
    const { rows } = await tx.query<TutorRow>(
      `SELECT ${COLUNAS} FROM tutors
        WHERE ($1::uuid IS NULL OR id > $1::uuid)
          AND ($3::uuid IS NULL OR clinic_id = $3::uuid)
        ORDER BY id
        LIMIT $2`,
      [query.cursor ?? null, query.limit + 1, query.clinicId ?? null],
    );
    const items = rows.slice(0, query.limit).map(toStored);
    const temMais = rows.length > query.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }
}
