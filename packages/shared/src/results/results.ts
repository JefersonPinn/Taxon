import { z } from 'zod';
import type { QualitativeOption } from '../catalog/analyte.js';
import type { OrderItemStatus, PatientSex, RangeStatus, ResultType } from '../domain/enums.js';

/**
 * Corpo de `PUT /order-items/:id/results`: lote de analitos digitados. Só os enviados mudam;
 * `null` apaga. Calculados não são enviados: saem da fórmula (PLANEJAMENTO §9).
 */
export const enterResultsRequestSchema = z.strictObject({
  results: z
    .array(
      z.strictObject({
        analyteId: z.uuid(),
        value: z.string().max(2000).nullable(),
      }),
    )
    .min(1)
    .max(200)
    .refine((r) => new Set(r.map((x) => x.analyteId)).size === r.length, {
      error: 'O mesmo analito aparece mais de uma vez.',
    }),
});
export type EnterResultsRequest = z.infer<typeof enterResultsRequestSchema>;

/** Devolução para a bancada com motivo obrigatório (RN-ITEM-05). */
export const returnItemRequestSchema = z.strictObject({
  reason: z.string().trim().min(1).max(500),
});
export type ReturnItemRequest = z.infer<typeof returnItemRequestSchema>;

/** Resultado gravado, com o snapshot congelado na digitação (RN-RES-01). */
export interface ResultView {
  readonly id: string;
  readonly revision: number;
  readonly valueRaw: string;
  readonly valueNumeric: string | null;
  readonly valueOption: string | null;
  readonly valueText: string | null;
  readonly rangeStatus: RangeStatus;
  readonly referenceRangeId: string | null;
  readonly unit: string | null;
  readonly methodology: string | null;
  readonly optimalMin: string | null;
  readonly optimalMax: string | null;
  readonly criticalMin: string | null;
  readonly criticalMax: string | null;
  readonly referenceText: string | null;
  readonly patientAgeMonths: number | null;
  readonly patientAgeIsEstimated: boolean;
  readonly patientSex: PatientSex | null;
  readonly species: string;
  readonly enteredBy: string;
  readonly enteredAt: string;
}

export interface WorksheetAnalyteView {
  readonly analyteId: string;
  readonly code: string;
  readonly name: string;
  readonly unit: string | null;
  readonly resultType: ResultType;
  readonly decimals: number;
  readonly qualitativeOptions: readonly QualitativeOption[] | null;
  readonly isRequired: boolean;
  readonly section: string | null;
  readonly result: ResultView | null;
}

/** Bancada de um item: analitos do exame, resultados e situação da conferência. */
export interface WorksheetView {
  readonly itemId: string;
  readonly orderId: string;
  readonly examName: string;
  readonly status: OrderItemStatus;
  readonly independentReviewRequired: boolean;
  readonly reviewedBy: string | null;
  readonly reviewedAt: string | null;
  readonly submittedBy: string | null;
  readonly submittedAt: string | null;
  readonly analytes: readonly WorksheetAnalyteView[];
}

/** Resposta da submissão: a faixa recalculada que mudou desde a digitação (RN-RANGE-11). */
export interface SubmitResultsResponse {
  readonly worksheet: WorksheetView;
  readonly rangeChangedAnalyteIds: readonly string[];
}
