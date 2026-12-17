import { describe, expect, it } from 'vitest';
import { assertExamFormulas, assertFieldsApplicable, assertOwnFormula } from './analyte-rules.js';

describe('assertFieldsApplicable', () => {
  it.each([
    ['NUMERIC', { unit: 'mg/dL', decimals: 1 }],
    ['CALCULATED', { unit: 'fL', decimals: 1, formula: '{A}' }],
    ['QUALITATIVE', { qualitativeOptions: [] }],
    ['TEXT', { name: 'x', methodology: null, isNotifiable: true, isActive: false }],
  ] as const)('aceita os campos próprios de %s', (tipo, campos) => {
    expect(() => {
      assertFieldsApplicable(tipo, campos);
    }).not.toThrow();
  });

  it.each([
    ['NUMERIC', 'formula'],
    ['NUMERIC', 'qualitativeOptions'],
    ['CALCULATED', 'qualitativeOptions'],
    ['QUALITATIVE', 'formula'],
    ['QUALITATIVE', 'unit'],
    ['QUALITATIVE', 'decimals'],
    ['TEXT', 'unit'],
    ['TEXT', 'decimals'],
    ['TEXT', 'formula'],
    ['TEXT', 'qualitativeOptions'],
  ] as const)('%s não aceita %s', (tipo, campo) => {
    expect(() => {
      assertFieldsApplicable(tipo, { [campo]: null });
    }).toThrow(expect.objectContaining({ code: 'ANALYTE_FIELD_NOT_APPLICABLE' }));
  });
});

describe('assertOwnFormula', () => {
  it('aceita fórmula que só referencia outros analitos, existam ou não', () => {
    expect(() => {
      assertOwnFormula('VCM', '{HT} / {HEM} * 10');
    }).not.toThrow();
  });

  it('erro de sintaxe vira FORMULA_SYNTAX com a posição na mensagem', () => {
    expect(() => {
      assertOwnFormula('VCM', '{HT} / ');
    }).toThrow(
      expect.objectContaining({
        code: 'FORMULA_SYNTAX',
        message: 'A fórmula tem um erro de sintaxe na posição 7.',
      }),
    );
  });

  it('auto-referência vira FORMULA_CYCLE', () => {
    expect(() => {
      assertOwnFormula('GLOB', '{GLOB} - 1');
    }).toThrow(
      expect.objectContaining({
        code: 'FORMULA_CYCLE',
        message: 'As fórmulas formam um ciclo: GLOB → GLOB.',
      }),
    );
  });
});

describe('[RN-FORM-03] assertExamFormulas', () => {
  it('aceita exame cujos calculados só referenciam analitos do exame', () => {
    expect(() => {
      assertExamFormulas([
        { code: 'HT', formula: null },
        { code: 'HEM', formula: null },
        { code: 'VCM', formula: '{HT} / {HEM} * 10' },
      ]);
    }).not.toThrow();
  });

  it('referência a analito fora do exame vira FORMULA_UNKNOWN_REF', () => {
    expect(() => {
      assertExamFormulas([{ code: 'VCM', formula: '{HT} / 2' }]);
    }).toThrow(
      expect.objectContaining({
        code: 'FORMULA_UNKNOWN_REF',
        message: 'A fórmula de VCM usa HT, que não está no exame.',
      }),
    );
  });

  it('ciclo entre analitos vira FORMULA_CYCLE', () => {
    expect(() => {
      assertExamFormulas([
        { code: 'A', formula: '{B} + 1' },
        { code: 'B', formula: '{A} * 2' },
      ]);
    }).toThrow(expect.objectContaining({ code: 'FORMULA_CYCLE' }));
  });
});
