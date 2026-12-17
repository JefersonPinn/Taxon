import { Inject, Injectable } from '@nestjs/common';
import type {
  AnalyteId,
  OrderItemStatus,
  PatientSex,
  QualitativeOption,
  RangeSex,
  RangeStatus,
  ReferenceRange,
  ReferenceRangeId,
  ResultType,
  SpeciesId,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type {
  ExamAnalyte,
  ItemContext,
  PatientFacts,
  ResultsRepository,
  ResultWrite,
  StoredResult,
} from '../domain/result-ports.js';

interface ResultRow {
  readonly id: string;
  readonly analyte_id: string;
  readonly revision: number;
  readonly value_raw: string;
  readonly value_numeric: string | null;
  readonly value_option: string | null;
  readonly value_text: string | null;
  readonly range_status: RangeStatus;
  readonly reference_range_id: string | null;
  readonly unit_snapshot: string | null;
  readonly methodology_snapshot: string | null;
  readonly optimal_min: string | null;
  readonly optimal_max: string | null;
  readonly critical_min: string | null;
  readonly critical_max: string | null;
  readonly reference_text_snapshot: string | null;
  readonly patient_age_months_snapshot: number | null;
  readonly patient_age_is_estimated_snapshot: boolean;
  readonly patient_sex_snapshot: PatientSex | null;
  readonly species_snapshot: string;
  readonly entered_by: string;
  readonly entered_at: Date;
}

/** Valores para o UPDATE/INSERT do resultado, em ordem a partir de `$3`. */
const valoresDo = (w: ResultWrite): unknown[] => [
  w.valueRaw,
  w.valueNumeric,
  w.valueOption,
  w.valueText,
  w.rangeStatus,
  w.range?.id ?? null,
  w.unit,
  w.methodology,
  w.range?.optimalMin ?? null,
  w.range?.optimalMax ?? null,
  w.range?.criticalMin ?? null,
  w.range?.criticalMax ?? null,
  w.range?.referenceText ?? null,
  w.patientAgeMonths,
  w.patientAgeIsEstimated,
  w.patientSex,
  w.species,
];

const COLUNAS_ESCRITAS = `value_raw, value_numeric, value_option, value_text, range_status,
  reference_range_id, unit_snapshot, methodology_snapshot, optimal_min_snapshot,
  optimal_max_snapshot, critical_min_snapshot, critical_max_snapshot, reference_text_snapshot,
  patient_age_months_snapshot, patient_age_is_estimated_snapshot, patient_sex_snapshot,
  species_snapshot`;

const SET_ESCRITO = COLUNAS_ESCRITAS.split(',')
  .map((c, i) => `${c.trim()} = $${String(i + 3)}`)
  .join(', ');

@Injectable()
export class PgResultsRepository implements ResultsRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async item(tx: Transaction, id: string, lock: boolean): Promise<ItemContext | undefined> {
    const { rows } = await tx.query<{
      id: string;
      order_id: string;
      exam_id: string;
      exam_name_snapshot: string;
      status: OrderItemStatus;
      reviewed_by: string | null;
      reviewed_at: Date | null;
      submitted_by: string | null;
      submitted_at: Date | null;
      clinic_id: string;
      clinic_branch_id: string;
      origin_lab_unit_id: string;
      processing_lab_unit_id: string;
      review_required: boolean;
    }>(
      `SELECT i.id, i.order_id, i.exam_id, i.exam_name_snapshot, i.status, i.reviewed_by,
              i.reviewed_at, i.submitted_by, i.submitted_at, o.clinic_id, o.clinic_branch_id,
              o.origin_lab_unit_id, o.processing_lab_unit_id,
              coalesce((t.settings ->> 'requireIndependentReview')::boolean, false)
                AS review_required
         FROM exam_order_items i
         JOIN exam_orders o ON o.id = i.order_id
         JOIN tenants t ON t.id = i.tenant_id
        WHERE i.id = $1
        ${lock ? 'FOR UPDATE OF i' : ''}`,
      [id],
    );
    const r = rows[0];
    return r === undefined
      ? undefined
      : {
          id: r.id,
          orderId: r.order_id,
          examId: r.exam_id,
          examName: r.exam_name_snapshot,
          status: r.status,
          reviewedBy: r.reviewed_by,
          reviewedAt: r.reviewed_at,
          submittedBy: r.submitted_by,
          submittedAt: r.submitted_at,
          clinicId: r.clinic_id,
          clinicBranchId: r.clinic_branch_id,
          originLabUnitId: r.origin_lab_unit_id,
          processingLabUnitId: r.processing_lab_unit_id,
          independentReviewRequired: r.review_required,
        };
  }

  async analytes(tx: Transaction, examId: string): Promise<readonly ExamAnalyte[]> {
    const { rows } = await tx.query<{
      id: string;
      code: string;
      name: string;
      unit: string | null;
      methodology: string | null;
      result_type: ResultType;
      decimals: number;
      qualitative_options: readonly QualitativeOption[] | null;
      formula: string | null;
      is_required: boolean;
      section: string | null;
    }>(
      `SELECT a.id, a.code, a.name, a.unit, a.methodology, a.result_type, a.decimals,
              a.qualitative_options, a.formula, ea.is_required, ea.section
         FROM exam_analytes ea JOIN analytes a ON a.id = ea.analyte_id
        WHERE ea.exam_id = $1
        ORDER BY ea.display_order, a.code`,
      [examId],
    );
    return rows.map((r) => ({
      id: r.id as AnalyteId,
      code: r.code,
      name: r.name,
      unit: r.unit,
      methodology: r.methodology,
      resultType: r.result_type,
      decimals: r.decimals,
      qualitativeOptions: r.qualitative_options,
      formula: r.formula,
      isRequired: r.is_required,
      section: r.section,
    }));
  }

  async results(tx: Transaction, itemId: string): Promise<readonly StoredResult[]> {
    const { rows } = await tx.query<ResultRow>(
      `SELECT id, analyte_id, revision, value_raw, value_numeric::text, value_option, value_text,
              range_status, reference_range_id, unit_snapshot, methodology_snapshot,
              optimal_min_snapshot::text AS optimal_min, optimal_max_snapshot::text AS optimal_max,
              critical_min_snapshot::text AS critical_min,
              critical_max_snapshot::text AS critical_max, reference_text_snapshot,
              patient_age_months_snapshot, patient_age_is_estimated_snapshot,
              patient_sex_snapshot, species_snapshot, entered_by, entered_at
         FROM exam_results
        WHERE order_item_id = $1 AND NOT is_locked
        ORDER BY analyte_id`,
      [itemId],
    );
    return rows.map((r) => ({
      id: r.id,
      analyteId: r.analyte_id as AnalyteId,
      revision: r.revision,
      valueRaw: r.value_raw,
      valueNumeric: r.value_numeric,
      valueOption: r.value_option,
      valueText: r.value_text,
      rangeStatus: r.range_status,
      referenceRangeId: r.reference_range_id,
      unit: r.unit_snapshot,
      methodology: r.methodology_snapshot,
      optimalMin: r.optimal_min,
      optimalMax: r.optimal_max,
      criticalMin: r.critical_min,
      criticalMax: r.critical_max,
      referenceText: r.reference_text_snapshot,
      patientAgeMonths: r.patient_age_months_snapshot,
      patientAgeIsEstimated: r.patient_age_is_estimated_snapshot,
      patientSex: r.patient_sex_snapshot,
      species: r.species_snapshot,
      enteredBy: r.entered_by,
      enteredAt: r.entered_at.toISOString(),
    }));
  }

  async patient(tx: Transaction, itemId: string): Promise<PatientFacts> {
    const { rows } = await tx.query<{
      species_id: string;
      species_name: string;
      sex: PatientSex;
      birth_date: string | null;
      birth_date_is_estimated: boolean;
      collected_on: string | null;
    }>(
      `SELECT p.species_id, s.common_name AS species_name, p.sex, p.birth_date::text,
              p.birth_date_is_estimated,
              (SELECT (max(sm.collected_at) AT TIME ZONE t.timezone)::date::text
                 FROM sample_order_items soi JOIN samples sm ON sm.id = soi.sample_id
                WHERE soi.order_item_id = i.id
                  AND sm.status NOT IN ('REJEITADA', 'DESCARTADA')) AS collected_on
         FROM exam_order_items i
         JOIN exam_orders o ON o.id = i.order_id
         JOIN patients p ON p.id = o.patient_id
         JOIN species s ON s.id = p.species_id
         JOIN tenants t ON t.id = i.tenant_id
        WHERE i.id = $1`,
      [itemId],
    );
    const r = rows[0];
    if (r === undefined) {
      throw new Error('paciente do item não retornado pelo banco');
    }
    return {
      speciesId: r.species_id as SpeciesId,
      speciesName: r.species_name,
      sex: r.sex,
      birthDate: r.birth_date,
      birthDateIsEstimated: r.birth_date_is_estimated,
      collectedOn: r.collected_on,
    };
  }

  async ranges(
    tx: Transaction,
    analyteIds: readonly string[],
    speciesId: string,
  ): Promise<readonly ReferenceRange[]> {
    const { rows } = await tx.query<{
      id: string;
      analyte_id: string;
      species_id: string;
      sex: RangeSex;
      min_age_months: number | null;
      max_age_months: number | null;
      optimal_min: string | null;
      optimal_max: string | null;
      critical_min: string | null;
      critical_max: string | null;
      reference_text: string | null;
      valid_from: Date;
      valid_to: Date | null;
    }>(
      `SELECT id, analyte_id, species_id, sex, min_age_months, max_age_months,
              optimal_min::text, optimal_max::text, critical_min::text, critical_max::text,
              reference_text, valid_from, valid_to
         FROM reference_ranges
        WHERE analyte_id = ANY($1::uuid[]) AND species_id = $2`,
      [analyteIds, speciesId],
    );
    return rows.map((r) => ({
      id: r.id as ReferenceRangeId,
      analyteId: r.analyte_id as AnalyteId,
      speciesId: r.species_id as SpeciesId,
      sex: r.sex,
      minAgeMonths: r.min_age_months,
      maxAgeMonths: r.max_age_months,
      optimalMin: r.optimal_min,
      optimalMax: r.optimal_max,
      criticalMin: r.critical_min,
      criticalMax: r.critical_max,
      referenceText: r.reference_text,
      validFrom: r.valid_from,
      validTo: r.valid_to,
    }));
  }

  async saveResult(
    tx: Transaction,
    tenantId: string,
    itemId: string,
    write: ResultWrite,
    touchEntry: boolean,
  ): Promise<void> {
    const entrada = touchEntry
      ? `, entered_by = $${String(valoresDo(write).length + 3)}, entered_at = now()`
      : '';
    const atualizado = await tx.query(
      `UPDATE exam_results SET ${SET_ESCRITO}${entrada}, updated_at = now()
        WHERE order_item_id = $1 AND analyte_id = $2 AND NOT is_locked`,
      [itemId, write.analyteId, ...valoresDo(write), ...(touchEntry ? [write.enteredBy] : [])],
    );
    if (atualizado.rowCount === 1) {
      return;
    }
    // $1..$4: tenant, id, item, analito; depois as colunas escritas e, por último, quem digitou.
    const escritos = [...valoresDo(write), write.enteredBy];
    const marcadores = escritos.map((_v, i) => `$${String(i + 5)}`).join(', ');
    await tx.query(
      `INSERT INTO exam_results
         (tenant_id, id, order_item_id, analyte_id, revision, ${COLUNAS_ESCRITAS}, entered_by)
       VALUES ($1, $2, $3, $4,
               (SELECT coalesce(max(revision), 0) + 1 FROM exam_results
                 WHERE order_item_id = $3 AND analyte_id = $4),
               ${marcadores})`,
      [tenantId, this.ids.next(), itemId, write.analyteId, ...escritos],
    );
  }

  async deleteResult(tx: Transaction, itemId: string, analyteId: string): Promise<void> {
    await tx.query(
      'DELETE FROM exam_results WHERE order_item_id = $1 AND analyte_id = $2 AND NOT is_locked',
      [itemId, analyteId],
    );
  }

  async receivedSamples(
    tx: Transaction,
    itemId: string,
  ): Promise<readonly { readonly id: string; readonly currentLabUnitId: string }[]> {
    const { rows } = await tx.query<{ id: string; current_lab_unit_id: string }>(
      `SELECT s.id, s.current_lab_unit_id
         FROM sample_order_items soi JOIN samples s ON s.id = soi.sample_id
        WHERE soi.order_item_id = $1 AND s.status = 'RECEBIDA'
        ORDER BY s.id
          FOR UPDATE OF s`,
      [itemId],
    );
    return rows.map((r) => ({ id: r.id, currentLabUnitId: r.current_lab_unit_id }));
  }

  async markSamplesProcessing(tx: Transaction, sampleIds: readonly string[]): Promise<void> {
    await tx.query(
      `UPDATE samples SET status = 'EM_PROCESSAMENTO', updated_at = now()
        WHERE id = ANY($1::uuid[])`,
      [sampleIds],
    );
  }

  async setReview(tx: Transaction, itemId: string, reviewerId: string | null): Promise<void> {
    await tx.query(
      `UPDATE exam_order_items
          SET reviewed_by = $2,
              reviewed_at = CASE WHEN $2::uuid IS NULL THEN NULL ELSE now() END,
              updated_at = now()
        WHERE id = $1`,
      [itemId, reviewerId],
    );
  }

  async markSubmitted(tx: Transaction, itemId: string, userId: string): Promise<void> {
    await tx.query(
      `UPDATE exam_order_items
          SET status = 'AGUARDANDO_LIBERACAO', submitted_by = $2, submitted_at = now(),
              updated_at = now()
        WHERE id = $1`,
      [itemId, userId],
    );
  }

  async setStatus(tx: Transaction, itemId: string, status: OrderItemStatus): Promise<void> {
    await tx.query('UPDATE exam_order_items SET status = $2, updated_at = now() WHERE id = $1', [
      itemId,
      status,
    ]);
  }
}
