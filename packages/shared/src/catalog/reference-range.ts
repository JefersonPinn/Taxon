import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { RANGE_SEXES, type RangeSex } from '../domain/enums.js';
import { pageQuerySchema } from '../pagination.js';

const DECIMAL = /^-?\d+(?:\.\d+)?$/;

/** Limite como texto decimal com ponto (`numeric` no banco, nunca float). */
const limit = z.string().regex(DECIMAL).nullable().optional();

type Limite = string | null | undefined;

interface Limites {
  readonly criticalMin?: Limite;
  readonly optimalMin?: Limite;
  readonly optimalMax?: Limite;
  readonly criticalMax?: Limite;
}

// O refine roda mesmo com campo inválido: só compara o que passou no formato.
const decimal = (v: Limite): Decimal | undefined =>
  DECIMAL.test(v ?? '') ? new Decimal(v ?? '') : undefined;

/** Crítico mínimo ≤ ótimo mínimo ≤ ótimo máximo ≤ crítico máximo, entre os informados. */
function limitesEmOrdem(faixa: Limites): boolean {
  const presentes = [faixa.criticalMin, faixa.optimalMin, faixa.optimalMax, faixa.criticalMax]
    .map(decimal)
    .filter((v) => v !== undefined);
  const emOrdem = presentes.every((v, i) => {
    const anterior = presentes[i - 1];
    return anterior === undefined || anterior.lte(v);
  });
  const [criticoMin, criticoMax] = [decimal(faixa.criticalMin), decimal(faixa.criticalMax)];
  const criticosDistintos =
    criticoMin === undefined || criticoMax === undefined || criticoMin.lt(criticoMax);
  return emOrdem && criticosDistintos;
}

/**
 * Corpo de `POST /reference-ranges` (PLANEJAMENTO §5, §9 e §15). Não há data de início: a
 * vigência começa no relógio do banco e encerra as faixas que a nova substitui.
 */
export const createReferenceRangeRequestSchema = z
  .strictObject({
    analyteId: z.uuid(),
    speciesId: z.uuid(),
    sex: z.enum(RANGE_SEXES),
    minAgeMonths: z.number().int().min(0).nullable().optional(),
    maxAgeMonths: z.number().int().min(1).nullable().optional(),
    criticalMin: limit,
    optimalMin: limit,
    optimalMax: limit,
    criticalMax: limit,
    referenceText: z.string().trim().min(1).max(500).nullable().optional(),
  })
  .refine(
    ({ minAgeMonths: min, maxAgeMonths: max }) =>
      typeof min !== 'number' || typeof max !== 'number' || min < max,
    { path: ['maxAgeMonths'], error: 'A idade máxima deve ser maior que a mínima.' },
  )
  .refine(limitesEmOrdem, {
    path: ['criticalMin'],
    error:
      'Os limites devem crescer: crítico mínimo ≤ ótimo mínimo ≤ ótimo máximo ≤ crítico máximo, com críticos diferentes.',
  })
  .refine(
    (f) =>
      [f.criticalMin, f.optimalMin, f.optimalMax, f.criticalMax, f.referenceText].some(
        (v) => typeof v === 'string',
      ),
    { path: ['referenceText'], error: 'Informe ao menos um limite ou o texto de referência.' },
  );
export type CreateReferenceRangeRequest = z.infer<typeof createReferenceRangeRequestSchema>;

/** Filtros de `GET /reference-ranges`; `current=true` traz só as faixas sem `valid_to`. */
export const listReferenceRangesQuerySchema = pageQuerySchema.extend({
  analyteId: z.uuid().optional(),
  speciesId: z.uuid().optional(),
  current: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type ListReferenceRangesQuery = z.infer<typeof listReferenceRangesQuerySchema>;

export interface ReferenceRangeView {
  readonly id: string;
  readonly analyteId: string;
  readonly speciesId: string;
  readonly sex: RangeSex;
  readonly minAgeMonths: number | null;
  readonly maxAgeMonths: number | null;
  readonly criticalMin: string | null;
  readonly optimalMin: string | null;
  readonly optimalMax: string | null;
  readonly criticalMax: string | null;
  readonly referenceText: string | null;
  readonly validFrom: string;
  readonly validTo: string | null;
}
