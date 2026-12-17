import { Inject, Injectable } from '@nestjs/common';
import type { ClinicBranchView, HeaderMode, Page, PageQuery } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type { ClinicBranchData, ClinicBranchRepository } from '../domain/ports.js';
import { addressFromDb, addressToDb } from './address-column.js';

interface ClinicBranchRow {
  readonly id: string;
  readonly clinic_id: string;
  readonly name: string;
  readonly cnpj: string | null;
  readonly address: Record<string, unknown>;
  readonly phone: string | null;
  readonly email: string | null;
  readonly header_mode: HeaderMode | null;
  readonly is_active: boolean;
}

const COLUNAS = 'id, clinic_id, name, cnpj, address, phone, email, header_mode, is_active';

const toView = (r: ClinicBranchRow): ClinicBranchView => ({
  id: r.id,
  clinicId: r.clinic_id,
  name: r.name,
  cnpj: r.cnpj,
  address: addressFromDb(r.address),
  phone: r.phone,
  email: r.email,
  headerMode: r.header_mode,
  isActive: r.is_active,
});

const unica = (rows: readonly ClinicBranchRow[]): ClinicBranchView => {
  const row = rows[0];
  if (row === undefined) {
    throw new Error('filial não retornada pelo banco');
  }
  return toView(row);
};

@Injectable()
export class PgClinicBranchRepository implements ClinicBranchRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(
    tx: Transaction,
    tenantId: string,
    clinicId: string,
    data: ClinicBranchData,
  ): Promise<ClinicBranchView> {
    const { rows } = await tx.query<ClinicBranchRow>(
      `INSERT INTO clinic_branches
         (tenant_id, id, clinic_id, name, cnpj, address, phone, email, header_mode, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ${COLUNAS}`,
      [
        tenantId,
        this.ids.next(),
        clinicId,
        data.name,
        data.cnpj,
        addressToDb(data.address),
        data.phone,
        data.email,
        data.headerMode,
        data.isActive,
      ],
    );
    return unica(rows);
  }

  async findForUpdate(
    tx: Transaction,
    clinicId: string,
    id: string,
  ): Promise<ClinicBranchView | undefined> {
    const { rows } = await tx.query<ClinicBranchRow>(
      `SELECT ${COLUNAS} FROM clinic_branches WHERE clinic_id = $1 AND id = $2 FOR UPDATE`,
      [clinicId, id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async update(tx: Transaction, id: string, data: ClinicBranchData): Promise<ClinicBranchView> {
    const { rows } = await tx.query<ClinicBranchRow>(
      `UPDATE clinic_branches
          SET name = $2, cnpj = $3, address = $4, phone = $5, email = $6, header_mode = $7,
              is_active = $8, updated_at = now()
        WHERE id = $1
        RETURNING ${COLUNAS}`,
      [
        id,
        data.name,
        data.cnpj,
        addressToDb(data.address),
        data.phone,
        data.email,
        data.headerMode,
        data.isActive,
      ],
    );
    return unica(rows);
  }

  async list(tx: Transaction, clinicId: string, page: PageQuery): Promise<Page<ClinicBranchView>> {
    const { rows } = await tx.query<ClinicBranchRow>(
      `SELECT ${COLUNAS} FROM clinic_branches
        WHERE clinic_id = $1 AND ($2::uuid IS NULL OR id > $2::uuid)
        ORDER BY id
        LIMIT $3`,
      [clinicId, page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }
}
