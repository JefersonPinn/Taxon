import { Inject, Injectable } from '@nestjs/common';
import type { BillingMode, ClinicView, HeaderMode, Page, PageQuery } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { ClinicPriceTableNotFoundError } from '../domain/errors.js';
import type { ClinicData, ClinicRepository } from '../domain/ports.js';

interface ClinicRow {
  readonly id: string;
  readonly legal_name: string;
  readonly trade_name: string;
  readonly cnpj: string | null;
  readonly billing_mode: BillingMode;
  readonly default_header_mode: HeaderMode;
  readonly price_table_id: string | null;
  readonly is_active: boolean;
}

const COLUNAS =
  'id, legal_name, trade_name, cnpj, billing_mode, default_header_mode, price_table_id, is_active';

const toView = (r: ClinicRow): ClinicView => ({
  id: r.id,
  legalName: r.legal_name,
  tradeName: r.trade_name,
  cnpj: r.cnpj,
  billingMode: r.billing_mode,
  defaultHeaderMode: r.default_header_mode,
  priceTableId: r.price_table_id,
  isActive: r.is_active,
});

const unica = (rows: readonly ClinicRow[]): ClinicView => {
  const row = rows[0];
  if (row === undefined) {
    throw new Error('clínica não retornada pelo banco');
  }
  return toView(row);
};

const tabelaInexistente = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23503' &&
  erro.constraint === 'clinics_price_table_fk';

@Injectable()
export class PgClinicRepository implements ClinicRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(tx: Transaction, tenantId: string, data: ClinicData): Promise<ClinicView> {
    return await this.gravar(
      tx,
      `INSERT INTO clinics
         (tenant_id, id, legal_name, trade_name, cnpj, billing_mode, default_header_mode,
          price_table_id, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUNAS}`,
      [tenantId, this.ids.next(), ...this.colunas(data)],
    );
  }

  async findForUpdate(tx: Transaction, id: string): Promise<ClinicView | undefined> {
    const { rows } = await tx.query<ClinicRow>(
      `SELECT ${COLUNAS} FROM clinics WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async exists(tx: Transaction, id: string): Promise<boolean> {
    const { rows } = await tx.query('SELECT 1 FROM clinics WHERE id = $1', [id]);
    return rows.length > 0;
  }

  async update(tx: Transaction, id: string, data: ClinicData): Promise<ClinicView> {
    return await this.gravar(
      tx,
      `UPDATE clinics
          SET legal_name = $2, trade_name = $3, cnpj = $4, billing_mode = $5,
              default_header_mode = $6, price_table_id = $7, is_active = $8, updated_at = now()
        WHERE id = $1
        RETURNING ${COLUNAS}`,
      [id, ...this.colunas(data)],
    );
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<ClinicView>> {
    const { rows } = await tx.query<ClinicRow>(
      `SELECT ${COLUNAS} FROM clinics
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  private colunas(data: ClinicData): unknown[] {
    return [
      data.legalName,
      data.tradeName,
      data.cnpj,
      data.billingMode,
      data.defaultHeaderMode,
      data.priceTableId,
      data.isActive,
    ];
  }

  private async gravar(tx: Transaction, sql: string, valores: unknown[]): Promise<ClinicView> {
    try {
      const { rows } = await tx.query<ClinicRow>(sql, valores);
      return unica(rows);
    } catch (erro) {
      if (tabelaInexistente(erro)) {
        throw new ClinicPriceTableNotFoundError();
      }
      throw erro;
    }
  }
}
