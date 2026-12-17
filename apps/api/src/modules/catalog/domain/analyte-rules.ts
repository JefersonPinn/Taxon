import {
  assertNever,
  checkFormulaDependencies,
  type AnalyteFormula,
  type FormulaDependencyProblem,
  type ResultType,
  type UpdateAnalyteRequest,
} from '@taxon/shared';
import {
  AnalyteFieldNotApplicableError,
  FormulaCycleError,
  FormulaSyntaxError,
  FormulaUnknownRefError,
} from './errors.js';

type CampoRestrito = 'unit' | 'decimals' | 'formula' | 'qualitativeOptions';

const PROPRIOS: Readonly<Record<ResultType, readonly CampoRestrito[]>> = {
  NUMERIC: ['unit', 'decimals'],
  CALCULATED: ['unit', 'decimals', 'formula'],
  QUALITATIVE: ['qualitativeOptions'],
  TEXT: [],
};

const RESTRITOS: readonly CampoRestrito[] = ['unit', 'decimals', 'formula', 'qualitativeOptions'];

/** Recusa alteração de campo que não existe para o tipo de resultado do analito. */
export function assertFieldsApplicable(
  resultType: ResultType,
  changes: Partial<Record<keyof UpdateAnalyteRequest, unknown>>,
): void {
  const proprios = PROPRIOS[resultType];
  if (RESTRITOS.some((campo) => campo in changes && !proprios.includes(campo))) {
    throw new AnalyteFieldNotApplicableError();
  }
}

/**
 * Valida a fórmula isolada: sintaxe e auto-referência. Referências a outros analitos só são
 * checadas no contexto de cada exame (`assertExamFormulas`).
 */
export function assertOwnFormula(code: string, formula: string): void {
  const problema = checkFormulaDependencies([{ code, formula }]).find(
    (p) => p.code !== 'FORMULA_UNKNOWN_REF',
  );
  if (problema !== undefined) {
    throw toError(problema);
  }
}

/** Valida as fórmulas dos analitos de um exame: insumos no exame e sem ciclos (RN-FORM-03). */
export function assertExamFormulas(analytes: readonly AnalyteFormula[]): void {
  const problema = checkFormulaDependencies(analytes)[0];
  if (problema !== undefined) {
    throw toError(problema);
  }
}

function toError(problema: FormulaDependencyProblem): Error {
  switch (problema.code) {
    case 'FORMULA_SYNTAX':
      return new FormulaSyntaxError(problema.position);
    case 'FORMULA_UNKNOWN_REF':
      return new FormulaUnknownRefError(problema.analyteCode, problema.reference);
    case 'FORMULA_CYCLE':
      return new FormulaCycleError(problema.cycle);
    default:
      return assertNever(problema);
  }
}
