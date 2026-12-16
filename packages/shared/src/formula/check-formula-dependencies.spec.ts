import { describe, expect, it } from 'vitest';
import { checkFormulaDependencies, type AnalyteFormula } from './check-formula-dependencies.js';

const digitado = (code: string): AnalyteFormula => ({ code, formula: null });
const calculado = (code: string, formula: string): AnalyteFormula => ({ code, formula });

describe('[RN-FORM-03] dependências das fórmulas do exame', () => {
  it('aceita fórmula que só referencia analitos do exame', () => {
    const hemograma = [digitado('HEM'), digitado('HCT'), calculado('VCM', '{HCT} / {HEM} * 10')];

    expect(checkFormulaDependencies(hemograma)).toEqual([]);
  });

  it('aceita calculado que depende de outro calculado', () => {
    const exame = [digitado('A'), calculado('B', '{A} * 2'), calculado('C', '{B} + 1')];

    expect(checkFormulaDependencies(exame)).toEqual([]);
  });

  it('rejeita referência a analito que não está no exame', () => {
    const exame = [digitado('HCT'), calculado('VCM', '{HCT} / {HEM} * 10')];

    expect(checkFormulaDependencies(exame)).toEqual([
      { code: 'FORMULA_UNKNOWN_REF', analyteCode: 'VCM', reference: 'HEM' },
    ]);
  });

  it('rejeita ciclo A → B → A', () => {
    const exame = [calculado('A', '{B} + 1'), calculado('B', '{A} * 2')];

    expect(checkFormulaDependencies(exame)).toEqual([
      { code: 'FORMULA_CYCLE', cycle: ['A', 'B', 'A'] },
    ]);
  });

  it('rejeita ciclo mais longo A → B → C → A', () => {
    const exame = [
      calculado('A', '{B}'),
      calculado('B', '{C}'),
      calculado('C', '{A} + {D}'),
      digitado('D'),
    ];

    expect(checkFormulaDependencies(exame)).toEqual([
      { code: 'FORMULA_CYCLE', cycle: ['A', 'B', 'C', 'A'] },
    ]);
  });

  it('o ciclo informado começa no analito que fecha o laço, não em quem depende dele', () => {
    const exame = [calculado('X', '{A}'), calculado('A', '{B}'), calculado('B', '{A}')];

    expect(checkFormulaDependencies(exame)).toEqual([
      { code: 'FORMULA_CYCLE', cycle: ['A', 'B', 'A'] },
    ]);
  });

  it('rejeita fórmula que referencia o próprio analito', () => {
    expect(checkFormulaDependencies([calculado('A', '{A} + 1')])).toEqual([
      { code: 'FORMULA_CYCLE', cycle: ['A', 'A'] },
    ]);
  });

  it('informa erro de sintaxe com o analito e a posição', () => {
    expect(checkFormulaDependencies([digitado('A'), calculado('B', '{A} +')])).toEqual([
      { code: 'FORMULA_SYNTAX', analyteCode: 'B', position: 5 },
    ]);
  });
});
