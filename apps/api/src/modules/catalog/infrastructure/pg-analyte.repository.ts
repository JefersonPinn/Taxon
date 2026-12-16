import { Inject, Injectable } from '@nestjs/common';
import type {
  AnalyteFormula,
  AnalyteView,
  Page,
  PageQuery,
  QualitativeOption,
  ResultType,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { AnalyteCodeTakenError } from '../domain/errors.js';
import type { AnalyteData, AnalyteRepository } from '../domain/ports.js';

interface AnalyteRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly unit: string | null;
  readonly result_type: ResultType;
  readonly decimals: number;
  readonly methodology: string | null;
  readonly qualitative_options: readonly QualitativeOption[] | null;
  readonly formula: string | null;
  readonly is_notifiable: boolean;
  readonly is_active: boolean;
}

const COLUNAS = `id, code, name, unit, result_type, decimals, methodology, qualitative_options,
  formula, is_notifiable, is_active`;

const toView = (r: AnalyteRow): AnalyteView => ({
  id: r.id,
  code: r.code,
  name: r.name,
  unit: r.unit,
  resultType: r.result_type,
  decimals: r.decimals,
  methodology: r.methodology,
  qualitativeOptions: r.qualitative_options,
  formula: r.formula,
  isNotifiable: r.is_notifiable,
  isActive: r.is_active,
});

const unica = (rows: readonly AnalyteRow[]): AnalyteRow => {
  const row = rows[0];
  if (row === undefined) {
    throw new Error('analito não retornado pelo banco');
  }
  return row;
};

const codigoRepetido = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23505' &&
  erro.constraint === 'analytes_code_uq';

const opcoes = (data: AnalyteData): string | null =>
  data.qualitativeOptions === null ? null : JSON.stringify(data.qualitativeOptions);

@Injectable()
export class PgAnalyteRepository implements AnalyteRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(tx: Transaction, tenantId: string, data: AnalyteData): Promise<AnalyteView> {
    try {
      const { rows } = await tx.query<AnalyteRow>(
        `INSERT INTO analytes (tenant_id, id, code, name, unit, result_type, decimals, methodology,
                               qualitative_options, formula, is_notifiable, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING ${COLUNAS}`,
        [
          tenantId,
          this.ids.next(),
          data.code,
          data.name,
          data.unit,
          data.resultType,
          data.decimals,
          data.methodology,
          opcoes(data),
          data.formula,
          data.isNotifiable,
          data.isActive,
        ],
      );
      return toView(unica(rows));
    } catch (erro) {
      if (codigoRepetido(erro)) {
        throw new AnalyteCodeTakenError();
      }
      throw erro;
    }
  }

  async findForUpdate(tx: Transaction, id: string): Promise<AnalyteView | undefined> {
    const { rows } = await tx.query<AnalyteRow>(
      `SELECT ${COLUNAS} FROM analytes WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async update(tx: Transaction, id: string, data: AnalyteData): Promise<AnalyteView> {
    const { rows } = await tx.query<AnalyteRow>(
      `UPDATE analytes
          SET name = $2, unit = $3, decimals = $4, methodology = $5, qualitative_options = $6,
              formula = $7, is_notifiable = $8, is_active = $9, updated_at = now()
        WHERE id = $1
        RETURNING ${COLUNAS}`,
      [
        id,
        data.name,
        data.unit,
        data.decimals,
        data.methodology,
        opcoes(data),
        data.formula,
        data.isNotifiable,
        data.isActive,
      ],
    );
    return toView(unica(rows));
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<AnalyteView>> {
    const { rows } = await tx.query<AnalyteRow>(
      `SELECT ${COLUNAS} FROM analytes
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  async examFormulasContaining(
    tx: Transaction,
    analyteId: string,
  ): Promise<readonly (readonly AnalyteFormula[])[]> {
    const { rows } = await tx.query<{ exam_id: string; code: string; formula: string | null }>(
      `SELECT ea.exam_id, a.code, a.formula
         FROM exam_analytes ea
         JOIN analytes a ON a.tenant_id = ea.tenant_id AND a.id = ea.analyte_id
        WHERE ea.exam_id IN (SELECT exam_id FROM exam_analytes WHERE analyte_id = $1)
        ORDER BY ea.exam_id, ea.display_order`,
      [analyteId],
    );
    const porExame = new Map<string, AnalyteFormula[]>();
    for (const { exam_id, code, formula } of rows) {
      porExame.set(exam_id, [...(porExame.get(exam_id) ?? []), { code, formula }]);
    }
    return [...porExame.values()];
  }
}
