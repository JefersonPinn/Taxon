import { Inject, Injectable } from '@nestjs/common';
import type { Page, PageQuery, SpeciesView } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { SpeciesNameTakenError } from '../domain/errors.js';
import type { SpeciesData, SpeciesRepository } from '../domain/ports.js';

interface SpeciesRow {
  readonly id: string;
  readonly common_name: string;
  readonly scientific_name: string | null;
  readonly is_active: boolean;
}

const COLUNAS = 'id, common_name, scientific_name, is_active';

const toView = (r: SpeciesRow): SpeciesView => ({
  id: r.id,
  commonName: r.common_name,
  scientificName: r.scientific_name,
  isActive: r.is_active,
});

const nomeRepetido = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23505' &&
  erro.constraint === 'species_name_uq';

@Injectable()
export class PgSpeciesRepository implements SpeciesRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(tx: Transaction, tenantId: string, data: SpeciesData): Promise<SpeciesView> {
    return await this.traduzindo(async () => {
      const { rows } = await tx.query<SpeciesRow>(
        `INSERT INTO species (tenant_id, id, common_name, scientific_name, is_active)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUNAS}`,
        [tenantId, this.ids.next(), data.commonName, data.scientificName, data.isActive],
      );
      return toView(this.unica(rows));
    });
  }

  async findForUpdate(tx: Transaction, id: string): Promise<SpeciesView | undefined> {
    const { rows } = await tx.query<SpeciesRow>(
      `SELECT ${COLUNAS} FROM species WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async update(tx: Transaction, id: string, data: SpeciesData): Promise<SpeciesView> {
    return await this.traduzindo(async () => {
      const { rows } = await tx.query<SpeciesRow>(
        `UPDATE species
            SET common_name = $2, scientific_name = $3, is_active = $4, updated_at = now()
          WHERE id = $1
          RETURNING ${COLUNAS}`,
        [id, data.commonName, data.scientificName, data.isActive],
      );
      return toView(this.unica(rows));
    });
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<SpeciesView>> {
    const { rows } = await tx.query<SpeciesRow>(
      `SELECT ${COLUNAS} FROM species
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  private unica(rows: readonly SpeciesRow[]): SpeciesRow {
    const row = rows[0];
    if (row === undefined) {
      throw new Error('espécie não retornada pelo banco');
    }
    return row;
  }

  private async traduzindo<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (erro) {
      if (nomeRepetido(erro)) {
        throw new SpeciesNameTakenError();
      }
      throw erro;
    }
  }
}
