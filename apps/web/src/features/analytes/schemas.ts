import {
  assertNever,
  checkFormulaDependencies,
  createAnalyteRequestSchema,
  formulaReferences,
  parseFormula,
  RESULT_TYPES,
  updateAnalyteRequestSchema,
  type ResultType,
} from '@taxon/shared';
import { z } from 'zod';
import { analytesMessages as m } from './messages';

/** Valores crus do formulário; cada tipo de resultado usa só uma parte deles. */
const valores = z.object({
  code: z.string(),
  name: z.string(),
  resultType: z.enum(RESULT_TYPES),
  methodology: z.string(),
  isNotifiable: z.boolean(),
  isActive: z.boolean(),
  unit: z.string(),
  decimals: z.string(),
  formula: z.string(),
  qualitativeOptions: z.array(z.object({ label: z.string(), isNormal: z.boolean() })),
});
export type AnalyteFormValues = z.input<typeof valores>;
type Valores = z.output<typeof valores>;

const ouNulo = (v: string) => (v.trim() === '' ? null : v);
const inteiro = (v: string) => (v.trim() === '' ? Number.NaN : Number(v));

export type FormulaFeedback =
  | { readonly ok: true; readonly message: string }
  | { readonly ok: false; readonly message: string };

/**
 * Mesma conferência da API para a fórmula isolada (sintaxe e uso do próprio analito), com o
 * parser da DSL do shared. Referência a outro analito só é checada no exame.
 */
export function formulaFeedback(code: string, formula: string): FormulaFeedback {
  if (formula.trim() === '') return { ok: true, message: m.formulaHint };
  const problema = checkFormulaDependencies([{ code: code.trim().toUpperCase(), formula }]).find(
    (p) => p.code !== 'FORMULA_UNKNOWN_REF',
  );
  if (problema === undefined) {
    const parsed = parseFormula(formula);
    return { ok: true, message: m.formulaOk(parsed.ok ? formulaReferences(parsed.ast) : []) };
  }
  return {
    ok: false,
    message:
      problema.code === 'FORMULA_SYNTAX' ? m.formulaSyntax(problema.position) : m.formulaSelf,
  };
}

const conferirFormula =
  (codigo: (v: { readonly code?: string | undefined }) => string) =>
  (
    v: { readonly code?: string | undefined; readonly formula?: string | undefined },
    ctx: z.RefinementCtx,
  ) => {
    if (v.formula === undefined) return;
    const retorno = formulaFeedback(codigo(v), v.formula);
    if (!retorno.ok) ctx.addIssue({ code: 'custom', path: ['formula'], message: retorno.message });
  };

const numerico = (v: Valores) => ({ unit: ouNulo(v.unit), decimals: inteiro(v.decimals) });

function paraCadastro(v: Valores): z.input<typeof createAnalyteRequestSchema> {
  const comum = {
    code: v.code,
    name: v.name,
    methodology: ouNulo(v.methodology),
    isNotifiable: v.isNotifiable,
  };
  switch (v.resultType) {
    case 'NUMERIC':
      return { ...comum, resultType: 'NUMERIC', ...numerico(v) };
    case 'CALCULATED':
      return { ...comum, resultType: 'CALCULATED', ...numerico(v), formula: v.formula };
    case 'QUALITATIVE':
      return { ...comum, resultType: 'QUALITATIVE', qualitativeOptions: v.qualitativeOptions };
    case 'TEXT':
      return { ...comum, resultType: 'TEXT' };
    default:
      return assertNever(v.resultType);
  }
}

export const createAnalyteFormSchema = valores
  .transform(paraCadastro)
  .pipe(createAnalyteRequestSchema)
  .superRefine(conferirFormula((v) => v.code ?? ''));

/** Na edição, código e tipo são fixos (PLANEJAMENTO §15): só vão os campos do tipo. */
export function updateAnalyteFormSchema(code: string, resultType: ResultType) {
  const paraEdicao = (v: Valores): z.input<typeof updateAnalyteRequestSchema> => {
    const comum = {
      name: v.name,
      methodology: ouNulo(v.methodology),
      isNotifiable: v.isNotifiable,
      isActive: v.isActive,
    };
    switch (resultType) {
      case 'NUMERIC':
        return { ...comum, ...numerico(v) };
      case 'CALCULATED':
        return { ...comum, ...numerico(v), formula: v.formula };
      case 'QUALITATIVE':
        return { ...comum, qualitativeOptions: v.qualitativeOptions };
      case 'TEXT':
        return comum;
      default:
        return assertNever(resultType);
    }
  };
  return valores
    .transform(paraEdicao)
    .pipe(updateAnalyteRequestSchema)
    .superRefine(conferirFormula(() => code));
}
