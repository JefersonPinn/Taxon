import { describe, expect, it } from 'vitest';
import { evaluateFormula } from './evaluate-formula.js';
import { parseFormula, type FormulaAst } from './parse-formula.js';

const ast = (formula: string): FormulaAst => {
  const resultado = parseFormula(formula);
  if (!resultado.ok) throw new Error(`fórmula inválida no teste: ${formula}`);
  return resultado.ast;
};

const insumos = (valores: Record<string, string>): ReadonlyMap<string, string> =>
  new Map(Object.entries(valores));

const VCM = ast('{HCT} / {HEM} * 10');

describe('[RN-FORM-02] avaliação correta', () => {
  it.each([
    ['42', '6', '70'],
    ['45', '5', '90'],
    ['37.5', '7.5', '50'],
  ])('VCM com HCT %s e HEM %s dá %s', (hct, hem, esperado) => {
    expect(evaluateFormula(VCM, insumos({ HCT: hct, HEM: hem }))).toEqual({
      status: 'OK',
      value: esperado,
    });
  });

  it('mantém a precisão da divisão sem arredondar (arredondar é só na exibição)', () => {
    const resultado = evaluateFormula(VCM, insumos({ HCT: '45', HEM: '6.5' }));

    expect(resultado).toMatchObject({ status: 'OK' });
    expect(resultado.status === 'OK' && resultado.value.startsWith('69.230769230769')).toBe(true);
  });

  it('respeita a precedência dos operadores', () => {
    expect(evaluateFormula(ast('2 + 3 * 4'), insumos({}))).toEqual({ status: 'OK', value: '14' });
    expect(evaluateFormula(ast('(2 + 3) * 4'), insumos({}))).toEqual({
      status: 'OK',
      value: '20',
    });
    expect(evaluateFormula(ast('10 - 4 - 3'), insumos({}))).toEqual({ status: 'OK', value: '3' });
    expect(evaluateFormula(ast('8 / 4 / 2'), insumos({}))).toEqual({ status: 'OK', value: '1' });
  });

  it('soma em decimal, sem erro de float', () => {
    expect(evaluateFormula(ast('{A} + {B}'), insumos({ A: '0.1', B: '0.2' }))).toEqual({
      status: 'OK',
      value: '0.3',
    });
  });

  it('pode dar resultado negativo', () => {
    expect(evaluateFormula(ast('{A} - {B}'), insumos({ A: '1', B: '3.5' }))).toEqual({
      status: 'OK',
      value: '-2.5',
    });
  });

  it('divisão por zero dá FORMULA_DIV_ZERO e deixa o resultado pendente', () => {
    expect(evaluateFormula(VCM, insumos({ HCT: '45', HEM: '0' }))).toEqual({
      status: 'PENDING',
      reason: 'FORMULA_DIV_ZERO',
    });
  });

  it('divisão por zero dentro do operando direito propaga FORMULA_DIV_ZERO', () => {
    expect(evaluateFormula(ast('1 + {A} / 0'), insumos({ A: '2' }))).toEqual({
      status: 'PENDING',
      reason: 'FORMULA_DIV_ZERO',
    });
  });

  it('divisão por expressão que dá zero também é FORMULA_DIV_ZERO', () => {
    expect(evaluateFormula(ast('{A} / ({B} - {B})'), insumos({ A: '1', B: '2' }))).toEqual({
      status: 'PENDING',
      reason: 'FORMULA_DIV_ZERO',
    });
  });
});

describe('[RN-FORM-03] calculado só resolve com todos os insumos', () => {
  it('fica pendente listando os insumos que faltam', () => {
    expect(evaluateFormula(ast('{HCT} / {HEM} * {X}'), insumos({ HEM: '6' }))).toEqual({
      status: 'PENDING',
      reason: 'MISSING_INPUT',
      missing: ['HCT', 'X'],
    });
  });

  it('não herda propriedades do protótipo como insumo', () => {
    expect(evaluateFormula(ast('{A}'), new Map())).toEqual({
      status: 'PENDING',
      reason: 'MISSING_INPUT',
      missing: ['A'],
    });
  });
});
