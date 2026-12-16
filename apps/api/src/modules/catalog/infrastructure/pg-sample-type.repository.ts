import { Inject, Injectable } from '@nestjs/common';
import type { Page, PageQuery, SampleTypeView } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type { SampleTypeData, SampleTypeRepository } from '../domain/ports.js';

interface SampleTypeRow {
  readonly id: string;
  readonly name: string;
  readonly container: string | null;
  readonly instructions: string | null;
  readonly is_active: boolean;
}

const COLUNAS = 'id, name, container, instructions, is_active';

const toView = (r: SampleTypeRow): SampleTypeView => ({
  id: r.id,
  name: r.name,
  container: r.container,
  instructions: r.instructions,
  isActive: r.is_active,
});

const unica = (rows: readonly SampleTypeRow[]): SampleTypeRow => {
  const row = rows[0];
  if (row === undefined) {
    throw new Error('tipo de amostra não retornado pelo banco');
  }
  return row;
};

@Injectable()
export class PgSampleTypeRepository implements SampleTypeRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(tx: Transaction, tenantId: string, data: SampleTypeData): Promise<SampleTypeView> {
    const { rows } = await tx.query<SampleTypeRow>(
      `INSERT INTO sample_types (tenant_id, id, name, container, instructions, is_active)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUNAS}`,
      [tenantId, this.ids.next(), data.name, data.container, data.instructions, data.isActive],
    );
    return toView(unica(rows));
  }

  async findForUpdate(tx: Transaction, id: string): Promise<SampleTypeView | undefined> {
    const { rows } = await tx.query<SampleTypeRow>(
      `SELECT ${COLUNAS} FROM sample_types WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async update(tx: Transaction, id: string, data: SampleTypeData): Promise<SampleTypeView> {
    const { rows } = await tx.query<SampleTypeRow>(
      `UPDATE sample_types
          SET name = $2, container = $3, instructions = $4, is_active = $5, updated_at = now()
        WHERE id = $1
        RETURNING ${COLUNAS}`,
      [id, data.name, data.container, data.instructions, data.isActive],
    );
    return toView(unica(rows));
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<SampleTypeView>> {
    const { rows } = await tx.query<SampleTypeRow>(
      `SELECT ${COLUNAS} FROM sample_types
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }
}
