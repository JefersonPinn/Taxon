import { describe, expect, it } from 'vitest';
import { decimalFromInput, decimalPtBr, formatIsoDate } from './format';

describe('decimal como texto (resultado, faixa, fator), sem passar por float', () => {
  it('exibe com vírgula', () => {
    expect(decimalPtBr('12.50')).toBe('12,50');
    expect(decimalPtBr('-3')).toBe('-3');
  });

  it('o digitado em pt-BR vai à API com ponto; vazio vira nulo', () => {
    expect(decimalFromInput(' 12,5 ')).toBe('12.5');
    expect(decimalFromInput('7.25')).toBe('7.25');
    expect(decimalFromInput('  ')).toBeNull();
  });
});

describe('data declarada (sem hora)', () => {
  it('exibe em pt-BR como foi declarada, sem deslocar pelo fuso', () => {
    expect(formatIsoDate('2024-01-01')).toBe('01/01/2024');
    expect(formatIsoDate('2023-12-31')).toBe('31/12/2023');
  });
});
