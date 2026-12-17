import { Inject, Injectable } from '@nestjs/common';
import type {
  ListReferenceRangesQuery,
  Page,
  RangeSex,
  ReferenceRangeView,
  ResultType,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { RangeOverlapError } from '../domain/errors.js';
import type { ReferenceRangeData, ReferenceRangeRepository } from '../domain/ports.js';

interface RangeRow {
  readonly id: string;
  readonly analyte_id: string;
  readonly species_id: string;
  readonly sex: RangeSex;
  readonly min_age_months: number | null;
  readonly max_age_months: number | null;
  readonly critical_min: string | null;
  readonly optimal_min: string | null;
  readonly optimal_max: string | null;
  readonly critical_max: string | null;
  readonly reference_text: string | null;
  readonly valid_from: Date;
  readonly valid_to: Date | null;
}

const COLUNAS = `id, analyte_id, species_id, sex, min_age_months, max_age_months, critical_min,
  optimal_min, optimal_max, critical_max, reference_text, valid_from, valid_to`;

const toView = (r: RangeRow): ReferenceRangeView => ({
  id: r.id,
  analyteId: r.analyte_id,
  speciesId: r.species_id,
  sex: r.sex,
  minAgeMonths: r.min_age_months,
  maxAgeMonths: r.max_age_months,
  criticalMin: r.critical_min,
  optimalMin: r.optimal_min,
  optimalMax: r.optimal_max,
  criticalMax: r.critical_max,
  referenceText: r.reference_text,
  validFrom: r.valid_from.toISOString(),
  validTo: r.valid_to?.toISOString() ?? null,
});

// Violação da EXCLUDE reference_ranges_no_overlap.
const sobreposicao = (erro: unknown): boolean =>
  typeof erro === 'object' && erro !== null && 'code' in erro && erro.code === '23P01';

@Injectable()
export class PgReferenceRangeRepository implements ReferenceRangeRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async analyteResultType(tx: Transaction, analyteId: string): Promise<ResultType | undefined> {
    const { rows } = await tx.query<{ result_type: ResultType }>(
      'SELECT result_type FROM analytes WHERE id = $1',
      [analyteId],
    );
    return rows[0]?.result_type;
  }

  async speciesExists(tx: Transaction, speciesId: string): Promise<boolean> {
    const { rows } = await tx.query('SELECT 1 FROM species WHERE id = $1', [speciesId]);
    return rows.length > 0;
  }

  async closeOverlapping(tx: Transaction, data: ReferenceRangeData): Promise<readonly string[]> {
    // Mesma chave e mesma regra de idade da EXCLUDE (PLANEJAMENTO §5): idade nula conta como 0.
    const { rows } = await tx.query<{ id: string }>(
      `UPDATE reference_ranges
          SET valid_to = now()
        WHERE analyte_id = $1 AND species_id = $2 AND sex = $3 AND valid_to IS NULL
          AND int4range(coalesce(min_age_months, 0), max_age_months, '[)')
              && int4range(coalesce($4::int, 0), $5::int, '[)')
        RETURNING id`,
      [data.analyteId, data.speciesId, data.sex, data.minAgeMonths, data.maxAgeMonths],
    );
    return rows.map((r) => r.id).sort();
  }

  async create(
    tx: Transaction,
    tenantId: string,
    createdBy: string,
    data: ReferenceRangeData,
  ): Promise<ReferenceRangeView> {
    try {
      const { rows } = await tx.query<RangeRow>(
        `INSERT INTO reference_ranges
           (tenant_id, id, analyte_id, species_id, sex, min_age_months, max_age_months,
            critical_min, optimal_min, optimal_max, critical_max, reference_text, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING ${COLUNAS}`,
        [
          tenantId,
          this.ids.next(),
          data.analyteId,
          data.speciesId,
          data.sex,
          data.minAgeMonths,
          data.maxAgeMonths,
          data.criticalMin,
          data.optimalMin,
          data.optimalMax,
          data.criticalMax,
          data.referenceText,
          createdBy,
        ],
      );
      const row = rows[0];
      if (row === undefined) {
        throw new Error('faixa não retornada pelo banco');
      }
      return toView(row);
    } catch (erro) {
      if (sobreposicao(erro)) {
        throw new RangeOverlapError();
      }
      throw erro;
    }
  }

  async list(tx: Transaction, query: ListReferenceRangesQuery): Promise<Page<ReferenceRangeView>> {
    const { rows } = await tx.query<RangeRow>(
      `SELECT ${COLUNAS} FROM reference_ranges
        WHERE ($1::uuid IS NULL OR analyte_id = $1::uuid)
          AND ($2::uuid IS NULL OR species_id = $2::uuid)
          AND (NOT $3::boolean OR valid_to IS NULL)
          AND ($4::uuid IS NULL OR id > $4::uuid)
        ORDER BY id
        LIMIT $5`,
      [
        query.analyteId ?? null,
        query.speciesId ?? null,
        query.current ?? false,
        query.cursor ?? null,
        query.limit + 1,
      ],
    );
    const items = rows.slice(0, query.limit).map(toView);
    const temMais = rows.length > query.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }
}
