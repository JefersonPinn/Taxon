import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { evaluateFormula } from './evaluate-formula.js';
import { parseFormula, type FormulaAst } from './parse-formula.js';

const ALFABETO_DA_DSL = /^[\s0-9.+\-*/(){}A-Z_]*$/;

const codigo = fc.stringMatching(/^[A-Z][A-Z0-9_]{0,5}$/);
const numero = fc.stringMatching(/^\d{1,4}(\.\d{1,3})?$/);

const { formula: astArbitraria } = fc.letrec<{ formula: FormulaAst }>((tie) => ({
  formula: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    numero.map((value): FormulaAst => ({ kind: 'num', value })),
    codigo.map((code): FormulaAst => ({ kind: 'ref', code })),
    fc
      .record({
        op: fc.constantFrom('+', '-', '*', '/'),
        left: tie('formula'),
        right: tie('formula'),
      })
      .map((bin): FormulaAst => ({ kind: 'bin', ...bin })),
  ),
}));

const imprimir = (ast: FormulaAst): string => {
  switch (ast.kind) {
    case 'num':
      return ast.value;
    case 'ref':
      return `{${ast.code}}`;
    case 'bin':
      return `(${imprimir(ast.left)} ${ast.op} ${imprimir(ast.right)})`;
  }
};

const valor = (formula: string, insumos: Record<string, string>): string => {
  const parsed = parseFormula(formula);
  if (!parsed.ok) throw new Error(`fórmula inválida no teste: ${formula}`);
  const resultado = evaluateFormula(parsed.ast, new Map(Object.entries(insumos)));
  if (resultado.status !== 'OK') throw new Error(`avaliação pendente: ${resultado.reason}`);
  return resultado.value;
};

const decimal = fc
  .tuple(fc.integer({ min: -99_999, max: 99_999 }), fc.integer({ min: 0, max: 3 }))
  .map(([n, casas]) => (n / 10 ** casas).toFixed(casas));

describe('[RN-FORM-01] DSL segura (propriedade)', () => {
  it('qualquer texto dá fórmula válida ou erro de sintaxe, nunca exceção', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (texto) => {
        expect(() => parseFormula(texto)).not.toThrow();
      }),
    );
  });

  it('caractere fora do alfabeto da DSL em qualquer posição invalida a fórmula', () => {
    const intruso = fc
      .string({ minLength: 1, maxLength: 1 })
      .filter((c) => !ALFABETO_DA_DSL.test(c));

    fc.assert(
      fc.property(astArbitraria, intruso, fc.nat(), (ast, c, onde) => {
        const formula = imprimir(ast);
        const i = onde % (formula.length + 1);

        expect(parseFormula(formula.slice(0, i) + c + formula.slice(i)).ok).toBe(false);
      }),
    );
  });

  it('imprimir e reler uma árvore devolve a mesma árvore', () => {
    fc.assert(
      fc.property(astArbitraria, (ast) => {
        expect(parseFormula(imprimir(ast))).toEqual({ ok: true, ast });
      }),
    );
  });
});

describe('[RN-FORM-02] avaliação correta (propriedade)', () => {
  it('soma e multiplicação são comutativas', () => {
    fc.assert(
      fc.property(decimal, decimal, (a, b) => {
        expect(valor('{A} + {B}', { A: a, B: b })).toBe(valor('{B} + {A}', { A: a, B: b }));
        expect(valor('{A} * {B}', { A: a, B: b })).toBe(valor('{B} * {A}', { A: a, B: b }));
      }),
    );
  });

  it('multiplicar e dividir pelo mesmo valor devolve o original', () => {
    fc.assert(
      fc.property(decimal, decimal, (a, b) => {
        fc.pre(Number(b) !== 0);

        expect(valor('({A} * {B}) / {B}', { A: a, B: b })).toBe(valor('{A}', { A: a }));
      }),
    );
  });

  it('valor menos ele mesmo dá zero', () => {
    fc.assert(
      fc.property(decimal, (a) => {
        expect(valor('{A} - {A}', { A: a })).toBe('0');
      }),
    );
  });
});
