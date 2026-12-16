import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type { RangeStatus } from '../domain/enums.js';
import { classify, type RangeLimits } from './classify.js';

const limites = (over: Partial<RangeLimits> = {}): RangeLimits => ({
  optimalMin: '5.5',
  optimalMax: '8.5',
  criticalMin: '3',
  criticalMax: '12',
  ...over,
});

const numerico = (value: string) => ({ type: 'NUMERIC', value }) as const;

describe('[RN-RANGE-03] sem faixa → SEM_REFERENCIA (classificação)', () => {
  it('resultado numérico sem faixa dá SEM_REFERENCIA', () => {
    expect(classify(numerico('7'), null)).toBe('SEM_REFERENCIA');
  });

  it('faixa sem nenhum limite numérico dá SEM_REFERENCIA', () => {
    const soTexto = limites({
      optimalMin: null,
      optimalMax: null,
      criticalMin: null,
      criticalMax: null,
    });

    expect(classify(numerico('7'), soTexto)).toBe('SEM_REFERENCIA');
  });
});

describe('[RN-RANGE-07] classificação numérica', () => {
  const casos: readonly (readonly [string, RangeStatus])[] = [
    ['5.5', 'OK'],
    ['8.5', 'OK'],
    ['7', 'OK'],
    ['5.49', 'ABAIXO'],
    ['3', 'ABAIXO'],
    ['8.51', 'ACIMA'],
    ['12', 'ACIMA'],
    ['2.99', 'CRITICO_BAIXO'],
    ['12.01', 'CRITICO_ALTO'],
  ];

  it.each(casos)('valor %s dá %s', (valor, esperado) => {
    expect(classify(numerico(valor), limites())).toBe(esperado);
  });

  it('crítico tem precedência sobre abaixo e acima', () => {
    const criticoIgualOtimo = limites({ criticalMin: '5.5', criticalMax: '8.5' });

    expect(classify(numerico('5'), criticoIgualOtimo)).toBe('CRITICO_BAIXO');
    expect(classify(numerico('9'), criticoIgualOtimo)).toBe('CRITICO_ALTO');
  });

  it('ignora limites nulos', () => {
    const soMinimo = limites({ optimalMax: null, criticalMin: null, criticalMax: null });

    expect(classify(numerico('1000'), soMinimo)).toBe('OK');
    expect(classify(numerico('1'), soMinimo)).toBe('ABAIXO');
  });

  it('com só limite superior, valor muito baixo dá OK', () => {
    const soMaximo = limites({ optimalMin: null, criticalMin: null, criticalMax: null });

    expect(classify(numerico('-1000'), soMaximo)).toBe('OK');
  });

  it('resultado calculado segue as mesmas regras do numérico', () => {
    expect(classify({ type: 'CALCULATED', value: '2' }, limites())).toBe('CRITICO_BAIXO');
  });
});

describe('[RN-RANGE-08] qualitativo e texto', () => {
  it('opção normal dá OK', () => {
    expect(classify({ type: 'QUALITATIVE', isNormal: true }, null)).toBe('OK');
  });

  it('opção anormal dá ALTERADO', () => {
    expect(classify({ type: 'QUALITATIVE', isNormal: false }, null)).toBe('ALTERADO');
  });

  it('texto dá NAO_APLICAVEL', () => {
    expect(classify({ type: 'TEXT' }, limites())).toBe('NAO_APLICAVEL');
  });
});

describe('[RN-RANGE-09] decimal, não float', () => {
  it('0.1 + 0.2 contra limite 0.3 classifica OK', () => {
    const soma = new Decimal('0.1').plus('0.2').toString();
    const ateTresDecimos = limites({
      optimalMin: '0',
      optimalMax: '0.3',
      criticalMin: null,
      criticalMax: null,
    });

    expect(classify(numerico(soma), ateTresDecimos)).toBe('OK');
  });

  it('compara valores com mais dígitos do que o float representa', () => {
    const limiteFino = limites({
      optimalMin: '0',
      optimalMax: '0.30000000000000001',
      criticalMin: null,
      criticalMax: null,
    });

    expect(classify(numerico('0.30000000000000002'), limiteFino)).toBe('ACIMA');
  });
});
