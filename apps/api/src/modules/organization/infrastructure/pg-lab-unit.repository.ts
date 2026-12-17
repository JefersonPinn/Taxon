import { Inject, Injectable } from '@nestjs/common';
import type { LabUnitView, Page, PageQuery } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { LabUnitCodeTakenError } from '../domain/errors.js';
import type { LabUnitData, LabUnitRepository } from '../domain/ports.js';
import { addressFromDb, addressToDb } from './address-column.js';

interface LabUnitRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly cnpj: string | null;
  readonly crmv_registration: string | null;
  readonly address: Record<string, unknown>;
  readonly phone: string | null;
  readonly is_active: boolean;
}

const COLUNAS = 'id, code, name, cnpj, crmv_registration, address, phone, is_active';

const toView = (r: LabUnitRow): LabUnitView => ({
  id: r.id,
  code: r.code,
  name: r.name,
  cnpj: r.cnpj,
  crmvRegistration: r.crmv_registration,
  address: addressFromDb(r.address),
  phone: r.phone,
  isActive: r.is_active,
});

const codigoRepetido = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23505' &&
  erro.constraint === 'lab_units_code_uq';

@Injectable()
export class PgLabUnitRepository implements LabUnitRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(tx: Transaction, tenantId: string, data: LabUnitData): Promise<LabUnitView> {
    try {
      const { rows } = await tx.query<LabUnitRow>(
        `INSERT INTO lab_units
           (tenant_id, id, code, name, cnpj, crmv_registration, address, phone, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUNAS}`,
        [
          tenantId,
          this.ids.next(),
          data.code,
          data.name,
          data.cnpj,
          data.crmvRegistration,
          addressToDb(data.address),
          data.phone,
          data.isActive,
        ],
      );
      return toView(this.unica(rows));
    } catch (erro) {
      if (codigoRepetido(erro)) {
        throw new LabUnitCodeTakenError();
      }
      throw erro;
    }
  }

  async findForUpdate(tx: Transaction, id: string): Promise<LabUnitView | undefined> {
    const { rows } = await tx.query<LabUnitRow>(
      `SELECT ${COLUNAS} FROM lab_units WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async update(tx: Transaction, id: string, data: Omit<LabUnitData, 'code'>): Promise<LabUnitView> {
    const { rows } = await tx.query<LabUnitRow>(
      `UPDATE lab_units
          SET name = $2, cnpj = $3, crmv_registration = $4, address = $5, phone = $6,
              is_active = $7, updated_at = now()
        WHERE id = $1
        RETURNING ${COLUNAS}`,
      [
        id,
        data.name,
        data.cnpj,
        data.crmvRegistration,
        addressToDb(data.address),
        data.phone,
        data.isActive,
      ],
    );
    return toView(this.unica(rows));
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<LabUnitView>> {
    const { rows } = await tx.query<LabUnitRow>(
      `SELECT ${COLUNAS} FROM lab_units
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  private unica(rows: readonly LabUnitRow[]): LabUnitRow {
    const row = rows[0];
    if (row === undefined) {
      throw new Error('unidade não retornada pelo banco');
    }
    return row;
  }
}
