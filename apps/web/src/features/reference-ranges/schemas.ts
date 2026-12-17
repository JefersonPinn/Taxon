import {
  createReferenceRangeRequestSchema,
  RANGE_SEXES,
  type ReferenceRangeView,
} from '@taxon/shared';
import { z } from 'zod';
import { decimalFromInput, decimalPtBr } from '@/lib/format';

const valores = z.object({
  analyteId: z.string().min(1),
  speciesId: z.string().min(1),
  sex: z.enum(RANGE_SEXES),
  minAgeMonths: z.string(),
  maxAgeMonths: z.string(),
  criticalMin: z.string(),
  optimalMin: z.string(),
  optimalMax: z.string(),
  criticalMax: z.string(),
  referenceText: z.string(),
});
export type RangeFormValues = z.input<typeof valores>;

const idade = (v: string) => (v.trim() === '' ? null : Number(v));
const limite = decimalFromInput;
const ouNulo = (v: string) => (v.trim() === '' ? null : v);

/** Mesmas regras da API: o formulário é convertido e validado pelo schema do shared. */
export const createRangeFormSchema = valores
  .transform((v): z.input<typeof createReferenceRangeRequestSchema> => ({
    analyteId: v.analyteId,
    speciesId: v.speciesId,
    sex: v.sex,
    minAgeMonths: idade(v.minAgeMonths),
    maxAgeMonths: idade(v.maxAgeMonths),
    criticalMin: limite(v.criticalMin),
    optimalMin: limite(v.optimalMin),
    optimalMax: limite(v.optimalMax),
    criticalMax: limite(v.criticalMax),
    referenceText: ouNulo(v.referenceText),
  }))
  .pipe(createReferenceRangeRequestSchema);

const texto = (v: string | null) => (v === null ? '' : decimalPtBr(v));

export const RANGE_FORM_EMPTY: RangeFormValues = {
  analyteId: '',
  speciesId: '',
  sex: 'ANY',
  minAgeMonths: '',
  maxAgeMonths: '',
  criticalMin: '',
  optimalMin: '',
  optimalMax: '',
  criticalMax: '',
  referenceText: '',
};

/** Nova versão parte da faixa vigente; a API encerra a anterior ao cadastrar. */
export function rangeFormFrom(f: ReferenceRangeView): RangeFormValues {
  return {
    analyteId: f.analyteId,
    speciesId: f.speciesId,
    sex: f.sex,
    minAgeMonths: f.minAgeMonths === null ? '' : String(f.minAgeMonths),
    maxAgeMonths: f.maxAgeMonths === null ? '' : String(f.maxAgeMonths),
    criticalMin: texto(f.criticalMin),
    optimalMin: texto(f.optimalMin),
    optimalMax: texto(f.optimalMax),
    criticalMax: texto(f.criticalMax),
    referenceText: f.referenceText ?? '',
  };
}
