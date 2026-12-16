import { Decimal } from 'decimal.js';
import { assertNever } from '../assert-never.js';
import { formulaReferences, type FormulaAst } from './parse-formula.js';

export type FormulaEvaluation =
  | { readonly status: 'OK'; readonly value: string }
  | { readonly status: 'PENDING'; readonly reason: 'FORMULA_DIV_ZERO' }
  | {
      readonly status: 'PENDING';
      readonly reason: 'MISSING_INPUT';
      readonly missing: readonly string[];
    };

/** Avalia em decimal; o arredondamento para `decimals` acontece só na exibição. */
export function evaluateFormula(
  ast: FormulaAst,
  inputs: ReadonlyMap<string, string>,
): FormulaEvaluation {
  const missing = formulaReferences(ast).filter((code) => !inputs.has(code));
  if (missing.length > 0) {
    return { status: 'PENDING', reason: 'MISSING_INPUT', missing };
  }
  const value = evaluate(ast, inputs);
  if (value === null) {
    return { status: 'PENDING', reason: 'FORMULA_DIV_ZERO' };
  }
  return { status: 'OK', value: value.toFixed() };
}

/** Retorna null quando há divisão por zero em qualquer ponto da árvore. */
function evaluate(node: FormulaAst, inputs: ReadonlyMap<string, string>): Decimal | null {
  switch (node.kind) {
    case 'num':
      return new Decimal(node.value);
    case 'ref':
      return new Decimal(inputs.get(node.code) ?? Number.NaN);
    case 'bin': {
      const left = evaluate(node.left, inputs);
      const right = evaluate(node.right, inputs);
      if (left === null || right === null) return null;
      switch (node.op) {
        case '+':
          return left.plus(right);
        case '-':
          return left.minus(right);
        case '*':
          return left.times(right);
        case '/':
          return right.isZero() ? null : left.dividedBy(right);
        default:
          return assertNever(node.op);
      }
    }
    default:
      return assertNever(node);
  }
}
