import { Inject, Injectable } from '@nestjs/common';
import type { ExamAnalyteInput, ExamAnalyteView, ExamView, Page, PageQuery } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { ExamCodeTakenError } from '../domain/errors.js';
import type { ExamAnalyteRef, ExamData, ExamRepository } from '../domain/ports.js';

interface ExamRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly sample_type_id: string;
  readonly turnaround_hours: number;
  readonly urgent_factor: string;
  readonly is_notifiable: boolean;
  readonly is_active: boolean;
}

interface ExamAnalyteRow {
  readonly exam_id: string;
  readonly analyte_id: string;
  readonly code: string;
  readonly name: string;
  readonly section: string | null;
}

// trim_scale: devolve '1.5' em vez de '1.50', o mesmo texto que o cliente enviou.
const COLUNAS = `id, code, name, sample_type_id, turnaround_hours,
  trim_scale(urgent_factor)::text AS urgent_factor, is_notifiable, is_active`;

const codigoRepetido = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23505' &&
  erro.constraint === 'exams_code_uq';

async function traduzindo(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (erro) {
    if (codigoRepetido(erro)) {
      throw new ExamCodeTakenError();
    }
    throw erro;
  }
}

@Injectable()
export class PgExamRepository implements ExamRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(tx: Transaction, tenantId: string, data: ExamData): Promise<string> {
    const id = this.ids.next();
    await traduzindo(() =>
      tx.query(
        `INSERT INTO exams (tenant_id, id, code, name, sample_type_id, turnaround_hours,
                            urgent_factor, is_notifiable, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          tenantId,
          id,
          data.code,
          data.name,
          data.sampleTypeId,
          data.turnaroundHours,
          data.urgentFactor,
          data.isNotifiable,
          data.isActive,
        ],
      ),
    );
    return id;
  }

  async update(tx: Transaction, id: string, data: ExamData): Promise<void> {
    await traduzindo(() =>
      tx.query(
        `UPDATE exams
            SET code = $2, name = $3, sample_type_id = $4, turnaround_hours = $5,
                urgent_factor = $6, is_notifiable = $7, is_active = $8, updated_at = now()
          WHERE id = $1`,
        [
          id,
          data.code,
          data.name,
          data.sampleTypeId,
          data.turnaroundHours,
          data.urgentFactor,
          data.isNotifiable,
          data.isActive,
        ],
      ),
    );
  }

  async replaceAnalytes(
    tx: Transaction,
    tenantId: string,
    examId: string,
    items: readonly ExamAnalyteInput[],
  ): Promise<void> {
    await tx.query('DELETE FROM exam_analytes WHERE exam_id = $1', [examId]);
    await tx.query(
      `INSERT INTO exam_analytes (tenant_id, exam_id, analyte_id, display_order, section)
       SELECT $1, $2, item.analyte_id, item.ordem, item.section
         FROM unnest($3::uuid[], $4::text[]) WITH ORDINALITY AS item(analyte_id, section, ordem)`,
      [tenantId, examId, items.map((i) => i.analyteId), items.map((i) => i.section ?? null)],
    );
  }

  async find(tx: Transaction, id: string, lock: boolean): Promise<ExamView | undefined> {
    const { rows } = await tx.query<ExamRow>(
      `SELECT ${COLUNAS} FROM exams WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`,
      [id],
    );
    const [exame] = await this.comAnalitos(tx, rows);
    return exame;
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<ExamView>> {
    const { rows } = await tx.query<ExamRow>(
      `SELECT ${COLUNAS} FROM exams
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = await this.comAnalitos(tx, rows.slice(0, page.limit));
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  async analytesByIds(tx: Transaction, ids: readonly string[]): Promise<readonly ExamAnalyteRef[]> {
    const { rows } = await tx.query<ExamAnalyteRef>(
      `SELECT a.id, a.code, a.formula
         FROM unnest($1::uuid[]) WITH ORDINALITY AS pedido(id, ordem)
         JOIN analytes a ON a.id = pedido.id
        ORDER BY pedido.ordem`,
      [ids],
    );
    return rows;
  }

  async sampleTypeExists(tx: Transaction, id: string): Promise<boolean> {
    const { rows } = await tx.query('SELECT 1 FROM sample_types WHERE id = $1', [id]);
    return rows.length > 0;
  }

  private async comAnalitos(tx: Transaction, exames: readonly ExamRow[]): Promise<ExamView[]> {
    const { rows } = await tx.query<ExamAnalyteRow>(
      `SELECT ea.exam_id, ea.analyte_id, a.code, a.name, ea.section
         FROM exam_analytes ea
         JOIN analytes a ON a.tenant_id = ea.tenant_id AND a.id = ea.analyte_id
        WHERE ea.exam_id = ANY($1::uuid[])
        ORDER BY ea.exam_id, ea.display_order`,
      [exames.map((e) => e.id)],
    );
    const porExame = new Map<string, ExamAnalyteView[]>();
    for (const r of rows) {
      const item = { analyteId: r.analyte_id, code: r.code, name: r.name, section: r.section };
      porExame.set(r.exam_id, [...(porExame.get(r.exam_id) ?? []), item]);
    }
    return exames.map((e) => ({
      id: e.id,
      code: e.code,
      name: e.name,
      sampleTypeId: e.sample_type_id,
      turnaroundHours: e.turnaround_hours,
      urgentFactor: e.urgent_factor,
      isNotifiable: e.is_notifiable,
      isActive: e.is_active,
      analytes: porExame.get(e.id) ?? [],
    }));
  }
}
