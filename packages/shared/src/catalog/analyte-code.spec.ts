import { describe, expect, it } from 'vitest';
import { parseFormula } from '../formula/parse-formula.js';
import { analyteCodeSchema } from './analyte-code.js';

describe('[RN-CAT-03] formato do código do analito', () => {
  it.each(['HCT', 'REL_AG', 'T4', 'GLOB2'])('aceita %j', (codigo) => {
    expect(analyteCodeSchema.parse(codigo)).toBe(codigo);
  });

  it('normaliza para maiúsculas e remove espaços nas bordas', () => {
    expect(analyteCodeSchema.parse('  rel_ag ')).toBe('REL_AG');
  });

  it.each(['', '4T', '_HCT', 'A/G', 'Na+', 'PT-T', 'HC T', 'ÁCIDO'])('rejeita %j', (codigo) => {
    expect(analyteCodeSchema.safeParse(codigo).success).toBe(false);
  });

  it('todo código aceito pode ser referenciado em fórmula', () => {
    const codigo = analyteCodeSchema.parse('rel_ag2');

    expect(parseFormula(`{${codigo}} * 2`).ok).toBe(true);
  });
});
