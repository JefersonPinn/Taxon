import { formulaReferences, parseFormula } from './parse-formula.js';

export interface AnalyteFormula {
  readonly code: string;
  readonly formula: string | null;
}

export type FormulaDependencyProblem =
  | { readonly code: 'FORMULA_SYNTAX'; readonly analyteCode: string; readonly position: number }
  | {
      readonly code: 'FORMULA_UNKNOWN_REF';
      readonly analyteCode: string;
      readonly reference: string;
    }
  | { readonly code: 'FORMULA_CYCLE'; readonly cycle: readonly string[] };

/** Valida as fórmulas de um exame: sintaxe, referências ao próprio exame e ausência de ciclos. */
export function checkFormulaDependencies(
  analytes: readonly AnalyteFormula[],
): readonly FormulaDependencyProblem[] {
  const problems: FormulaDependencyProblem[] = [];
  const known = new Set(analytes.map((a) => a.code));
  const graph = new Map<string, readonly string[]>();

  for (const { code, formula } of analytes) {
    if (formula === null) continue;
    const parsed = parseFormula(formula);
    if (!parsed.ok) {
      problems.push({ code: 'FORMULA_SYNTAX', analyteCode: code, position: parsed.error.position });
      continue;
    }
    const references = formulaReferences(parsed.ast);
    for (const reference of references.filter((r) => !known.has(r))) {
      problems.push({ code: 'FORMULA_UNKNOWN_REF', analyteCode: code, reference });
    }
    graph.set(code, references);
  }

  return [...problems, ...findCycles(graph)];
}

function findCycles(graph: ReadonlyMap<string, readonly string[]>): FormulaDependencyProblem[] {
  const cycles: FormulaDependencyProblem[] = [];
  const done = new Set<string>();
  const path: string[] = [];

  const visit = (node: string): void => {
    const start = path.indexOf(node);
    if (start >= 0) {
      cycles.push({ code: 'FORMULA_CYCLE', cycle: [...path.slice(start), node] });
      return;
    }
    if (done.has(node)) return;
    path.push(node);
    for (const next of graph.get(node) ?? []) visit(next);
    path.pop();
    done.add(node);
  };

  for (const node of graph.keys()) visit(node);
  return cycles;
}
