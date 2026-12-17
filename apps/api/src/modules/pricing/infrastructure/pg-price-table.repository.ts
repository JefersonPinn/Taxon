import { Inject, Injectable } from '@nestjs/common';
import type {
  Page,
  PageQuery,
  PriceItemListQuery,
  PriceItemView,
  PriceTableView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type { PriceTableRepository } from '../domain/ports.js';

interface TableRow {
  readonly id: string;
  readonly name: string;
  readonly is_default: boolean;
}

interface ItemRow {
  readonly id: string;
  readonly price_table_id: string;
  readonly exam_id: string;
  readonly price: string;
  readonly valid_from: Date;
  readonly valid_to: Date | null;
}

const TABELA = 'id, name, is_default';
const ITEM = 'id, price_table_id, exam_id, price, valid_from, valid_to';

const tabela = (r: TableRow): PriceTableView => ({
  id: r.id,
  name: r.name,
  isDefault: r.is_default,
});

const item = (r: ItemRow): PriceItemView => ({
  id: r.id,
  priceTableId: r.price_table_id,
  examId: r.exam_id,
  price: r.price,
  validFrom: r.valid_from.toISOString(),
  validTo: r.valid_to?.toISOString() ?? null,
});

function unica<R, V>(rows: readonly R[], para: (r: R) => V): V {
  const row = rows[0];
  if (row === undefined) {
    throw new Error('linha não retornada pelo banco');
  }
  return para(row);
}

@Injectable()
export class PgPriceTableRepository implements PriceTableRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(tx: Transaction, tenantId: string, name: string): Promise<PriceTableView> {
    const { rows } = await tx.query<TableRow>(
      `INSERT INTO price_tables (tenant_id, id, name) VALUES ($1, $2, $3) RETURNING ${TABELA}`,
      [tenantId, this.ids.next(), name],
    );
    return unica(rows, tabela);
  }

  async findForUpdate(tx: Transaction, id: string): Promise<PriceTableView | undefined> {
    const { rows } = await tx.query<TableRow>(
      `SELECT ${TABELA} FROM price_tables WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : tabela(row);
  }

  async exists(tx: Transaction, id: string): Promise<boolean> {
    const { rows } = await tx.query('SELECT 1 FROM price_tables WHERE id = $1', [id]);
    return rows.length > 0;
  }

  async rename(tx: Transaction, id: string, name: string): Promise<PriceTableView> {
    const { rows } = await tx.query<TableRow>(
      `UPDATE price_tables SET name = $2, updated_at = now() WHERE id = $1 RETURNING ${TABELA}`,
      [id, name],
    );
    return unica(rows, tabela);
  }

  async makeDefault(tx: Transaction, id: string): Promise<string | null> {
    // Desmarca antes de marcar: o índice parcial único não é adiável.
    const { rows } = await tx.query<{ id: string }>(
      `UPDATE price_tables SET is_default = false, updated_at = now()
        WHERE is_default AND id <> $1 RETURNING id`,
      [id],
    );
    await tx.query('UPDATE price_tables SET is_default = true, updated_at = now() WHERE id = $1', [
      id,
    ]);
    return rows[0]?.id ?? null;
  }

  async unsetDefault(tx: Transaction, id: string): Promise<void> {
    await tx.query('UPDATE price_tables SET is_default = false, updated_at = now() WHERE id = $1', [
      id,
    ]);
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<PriceTableView>> {
    const { rows } = await tx.query<TableRow>(
      `SELECT ${TABELA} FROM price_tables
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(tabela);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  async examExists(tx: Transaction, examId: string): Promise<boolean> {
    const { rows } = await tx.query('SELECT 1 FROM exams WHERE id = $1', [examId]);
    return rows.length > 0;
  }

  async closeCurrent(
    tx: Transaction,
    priceTableId: string,
    examId: string,
  ): Promise<PriceItemView | undefined> {
    const { rows } = await tx.query<ItemRow>(
      `UPDATE price_table_items SET valid_to = now()
        WHERE price_table_id = $1 AND exam_id = $2 AND valid_to IS NULL
        RETURNING ${ITEM}`,
      [priceTableId, examId],
    );
    const row = rows[0];
    return row === undefined ? undefined : item(row);
  }

  async createItem(
    tx: Transaction,
    tenantId: string,
    data: { priceTableId: string; examId: string; price: string },
  ): Promise<PriceItemView> {
    const { rows } = await tx.query<ItemRow>(
      `INSERT INTO price_table_items (tenant_id, id, price_table_id, exam_id, price)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${ITEM}`,
      [tenantId, this.ids.next(), data.priceTableId, data.examId, data.price],
    );
    return unica(rows, item);
  }

  async findItemForUpdate(
    tx: Transaction,
    priceTableId: string,
    id: string,
  ): Promise<PriceItemView | undefined> {
    const { rows } = await tx.query<ItemRow>(
      `SELECT ${ITEM} FROM price_table_items
        WHERE price_table_id = $1 AND id = $2 FOR UPDATE`,
      [priceTableId, id],
    );
    const row = rows[0];
    return row === undefined ? undefined : item(row);
  }

  async closeItem(tx: Transaction, id: string): Promise<PriceItemView> {
    const { rows } = await tx.query<ItemRow>(
      `UPDATE price_table_items SET valid_to = now() WHERE id = $1 RETURNING ${ITEM}`,
      [id],
    );
    return unica(rows, item);
  }

  async listItems(
    tx: Transaction,
    priceTableId: string,
    query: PriceItemListQuery,
  ): Promise<Page<PriceItemView>> {
    const { rows } = await tx.query<ItemRow>(
      `SELECT ${ITEM} FROM price_table_items
        WHERE price_table_id = $1
          AND ($2::uuid IS NULL OR exam_id = $2::uuid)
          AND (NOT $3::boolean OR valid_to IS NULL)
          AND ($4::uuid IS NULL OR id > $4::uuid)
        ORDER BY id
        LIMIT $5`,
      [priceTableId, query.examId ?? null, query.current, query.cursor ?? null, query.limit + 1],
    );
    const items = rows.slice(0, query.limit).map(item);
    const temMais = rows.length > query.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }
}
