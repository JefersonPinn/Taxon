import { describe, expect, it } from 'vitest';
import { formulaReferences, parseFormula } from './parse-formula.js';

describe('[RN-FORM-01] DSL segura', () => {
  it('aceita referências, números, operadores e parênteses', () => {
    const resultado = parseFormula('({HCT} / {HEM}) * 10 + 0.5 - {HGB}');

    expect(resultado.ok).toBe(true);
  });

  it('monta a árvore respeitando a precedência de * e / sobre + e -', () => {
    expect(parseFormula('{A} + {B} * 2')).toEqual({
      ok: true,
      ast: {
        kind: 'bin',
        op: '+',
        left: { kind: 'ref', code: 'A' },
        right: {
          kind: 'bin',
          op: '*',
          left: { kind: 'ref', code: 'B' },
          right: { kind: 'num', value: '2' },
        },
      },
    });
  });

  it('associa operadores de mesma precedência da esquerda para a direita', () => {
    expect(parseFormula('8 / 4 / 2')).toEqual({
      ok: true,
      ast: {
        kind: 'bin',
        op: '/',
        left: {
          kind: 'bin',
          op: '/',
          left: { kind: 'num', value: '8' },
          right: { kind: 'num', value: '4' },
        },
        right: { kind: 'num', value: '2' },
      },
    });
  });

  it('ignora espaços', () => {
    expect(parseFormula('  {A}*2 ')).toEqual(parseFormula('{A} * 2'));
  });

  it('lista as referências sem repetição, na ordem em que aparecem', () => {
    const resultado = parseFormula('{HCT} / {HEM} * {HCT}');
    if (!resultado.ok) throw new Error('fórmula deveria ser válida');

    expect(formulaReferences(resultado.ast)).toEqual(['HCT', 'HEM']);
  });

  it.each([
    ['identificador livre', 'HCT / 2'],
    ['chamada de função', 'Math.max({A}, 1)'],
    ['constructor', 'constructor'],
    ['__proto__', '{__proto__}'],
    ['acesso a propriedade', '{A}.constructor'],
    ['string', "'1' + {A}"],
    ['string com aspas duplas', '"x"'],
    ['template literal', '`${1}`'],
    ['referência em minúsculas', '{hct}'],
    ['referência vazia', '{}'],
    ['chave não fechada', '{HCT / 2'],
    ['operador sobrando', '{A} +'],
    ['operadores seguidos', '{A} * / 2'],
    ['menos unário', '-{A}'],
    ['parêntese não fechado', '({A} + 1'],
    ['parêntese a mais', '{A} + 1)'],
    ['parênteses vazios', '()'],
    ['fórmula vazia', ''],
    ['só espaços', '   '],
    ['número com vírgula', '1,5 * {A}'],
    ['número terminado em ponto', '1. * {A}'],
    ['expoente', '1e3 * {A}'],
    ['potência', '{A} ** 2'],
    ['operando colado', '2{A}'],
    ['ponto e vírgula', '{A}; {B}'],
  ])('rejeita %s: %j', (_caso, formula) => {
    expect(parseFormula(formula)).toMatchObject({ ok: false, error: { code: 'FORMULA_SYNTAX' } });
  });

  it.each([
    ['caractere inválido', '{A} + x', 6],
    ['fórmula termina sem operando', '{A} +', 5],
    ['parêntese não fechado no fim', '({A} + 1', 8],
    ['parêntese fechado por outro operando', '(1 2', 3],
    ['parênteses vazios', '()', 1],
    ['operadores seguidos', '{A} * / 2', 6],
    ['operando sobrando', '2{A}', 1],
  ])('informa a posição do erro (%s)', (_caso, formula, posicao) => {
    expect(parseFormula(formula)).toEqual({
      ok: false,
      error: { code: 'FORMULA_SYNTAX', position: posicao },
    });
  });
});
