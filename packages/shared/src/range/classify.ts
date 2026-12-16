import { Decimal } from 'decimal.js';
import { assertNever } from '../assert-never.js';
import type { RangeStatus } from '../domain/enums.js';

export interface RangeLimits {
  readonly optimalMin: string | null;
  readonly optimalMax: string | null;
  readonly criticalMin: string | null;
  readonly criticalMax: string | null;
}

export type ClassifiableResult =
  | { readonly type: 'NUMERIC' | 'CALCULATED'; readonly value: string }
  | { readonly type: 'QUALITATIVE'; readonly isNormal: boolean }
  | { readonly type: 'TEXT' };

/** PLANEJAMENTO §9: limites inclusivos, crítico antes de ótimo, comparação sempre em decimal. */
export function classify(result: ClassifiableResult, range: RangeLimits | null): RangeStatus {
  switch (result.type) {
    case 'TEXT':
      return 'NAO_APLICAVEL';
    case 'QUALITATIVE':
      return result.isNormal ? 'OK' : 'ALTERADO';
    case 'NUMERIC':
    case 'CALCULATED':
      return classifyNumeric(new Decimal(result.value), range);
    default:
      return assertNever(result);
  }
}

function classifyNumeric(value: Decimal, range: RangeLimits | null): RangeStatus {
  if (range === null || !hasNumericLimit(range)) {
    return 'SEM_REFERENCIA';
  }
  const { optimalMin, optimalMax, criticalMin, criticalMax } = range;
  if (criticalMin !== null && value.lessThan(criticalMin)) return 'CRITICO_BAIXO';
  if (criticalMax !== null && value.greaterThan(criticalMax)) return 'CRITICO_ALTO';
  if (optimalMin !== null && value.lessThan(optimalMin)) return 'ABAIXO';
  if (optimalMax !== null && value.greaterThan(optimalMax)) return 'ACIMA';
  return 'OK';
}

function hasNumericLimit(range: RangeLimits): boolean {
  return [range.optimalMin, range.optimalMax, range.criticalMin, range.criticalMax].some(
    (limit) => limit !== null,
  );
}
