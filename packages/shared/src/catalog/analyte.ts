import { z } from 'zod';
import type { ResultType } from '../domain/enums.js';
import { analyteCodeSchema } from './analyte-code.js';

const name = z.string().trim().min(1).max(100);
const unit = z.string().trim().min(1).max(30).nullable();
const decimals = z.number().int().min(0).max(6);
const methodology = z.string().trim().min(1).max(200).nullable();
const formula = z.string().trim().min(1).max(500);

const qualitativeOptionSchema = z.strictObject({
  label: z.string().trim().min(1).max(100),
  isNormal: z.boolean(),
});
export type QualitativeOption = z.infer<typeof qualitativeOptionSchema>;

const qualitativeOptions = z
  .array(qualitativeOptionSchema)
  .min(1)
  .max(50)
  .refine((opcoes) => new Set(opcoes.map((o) => o.label.toLowerCase())).size === opcoes.length);

const comum = {
  code: analyteCodeSchema,
  name,
  methodology: methodology.optional(),
  isNotifiable: z.boolean().default(false),
};

const numerico = { unit: unit.optional(), decimals: decimals.default(2) };

/**
 * Corpo de `POST /analytes`. Os campos aceitos dependem do tipo de resultado. A sintaxe da
 * fórmula e as referências são validadas no domínio (PLANEJAMENTO §5 e §15).
 */
export const createAnalyteRequestSchema = z.discriminatedUnion('resultType', [
  z.strictObject({ ...comum, ...numerico, resultType: z.literal('NUMERIC') }),
  z.strictObject({ ...comum, ...numerico, resultType: z.literal('CALCULATED'), formula }),
  z.strictObject({ ...comum, resultType: z.literal('QUALITATIVE'), qualitativeOptions }),
  z.strictObject({ ...comum, resultType: z.literal('TEXT') }),
]);
export type CreateAnalyteRequest = z.infer<typeof createAnalyteRequestSchema>;

/**
 * Corpo de `PATCH /analytes/:id`. Código e tipo de resultado são imutáveis: mudar exige
 * analito novo e desativar o antigo (PLANEJAMENTO §15).
 */
export const updateAnalyteRequestSchema = z
  .strictObject({
    name: name.optional(),
    unit: unit.optional(),
    decimals: decimals.optional(),
    methodology: methodology.optional(),
    qualitativeOptions: qualitativeOptions.optional(),
    formula: formula.optional(),
    isNotifiable: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((corpo) => Object.keys(corpo).length > 0);
export type UpdateAnalyteRequest = z.infer<typeof updateAnalyteRequestSchema>;

export interface AnalyteView {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly unit: string | null;
  readonly resultType: ResultType;
  readonly decimals: number;
  readonly methodology: string | null;
  readonly qualitativeOptions: readonly QualitativeOption[] | null;
  readonly formula: string | null;
  readonly isNotifiable: boolean;
  readonly isActive: boolean;
}
