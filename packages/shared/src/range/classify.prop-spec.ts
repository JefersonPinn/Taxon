import { Decimal } from 'decimal.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { RangeStatus } from '../domain/enums.js';
import { classify, type RangeLimits } from './classify.js';
import { parseResultValue } from './parse-result-value.js';

const ORDEM: Readonly<Partial<Record<RangeStatus, number>>> = {
  CRITICO_BAIXO: 0,
  ABAIXO: 1,
  OK: 2,
  ACIMA: 3,
  CRITICO_ALTO: 4,
};

const decimalTexto = fc
  .tuple(fc.integer({ min: -100_000, max: 100_000 }), fc.integer({ min: 0, max: 4 }))
  .map(([inteiro, escala]) =>
    new Decimal(inteiro).dividedBy(new Decimal(10).pow(escala)).toFixed(),
  );

const limitesCoerentes = fc
  .array(decimalTexto, { minLength: 4, maxLength: 4 })
  .map((valores): RangeLimits => {
    const [criticalMin = '0', optimalMin = '0', optimalMax = '0', criticalMax = '0'] = [
      ...valores,
    ].sort((a, b) => new Decimal(a).comparedTo(b));
    return { criticalMin, optimalMin, optimalMax, criticalMax };
  });

const severidade = (valor: string, limites: RangeLimits): number => {
  const status = classify({ type: 'NUMERIC', value: valor }, limites);
  const posicao = ORDEM[status];
  if (posicao === undefined) throw new Error(`status inesperado: ${status}`);
  return posicao;
};

describe('[RN-RANGE-07] classificação (propriedade)', () => {
  it('é monotônica: valor maior nunca dá status mais baixo', () => {
    fc.assert(
      fc.property(limitesCoerentes, decimalTexto, decimalTexto, (limites, a, b) => {
        const [menor, maior] = new Decimal(a).lessThanOrEqualTo(b) ? [a, b] : [b, a];

        expect(severidade(menor, limites)).toBeLessThanOrEqual(severidade(maior, limites));
      }),
    );
  });

  it('valor entre optimal_min e optimal_max (inclusivo) dá OK', () => {
    fc.assert(
      fc.property(limitesCoerentes, fc.double({ min: 0, max: 1, noNaN: true }), (limites, t) => {
        const min = new Decimal(limites.optimalMin ?? '0');
        const max = new Decimal(limites.optimalMax ?? '0');
        const valor = min.plus(max.minus(min).times(t.toFixed(4))).toFixed();

        expect(classify({ type: 'NUMERIC', value: valor }, limites)).toBe('OK');
      }),
    );
  });
});

describe('[RN-RANGE-09] decimal, não float (propriedade)', () => {
  it('vírgula e ponto produzem o mesmo valor e a mesma classificação', () => {
    fc.assert(
      fc.property(limitesCoerentes, decimalTexto, (limites, valor) => {
        const comPonto = parseResultValue(valor);
        const comVirgula = parseResultValue(valor.replace('.', ','));

        expect(comVirgula?.value).toBe(comPonto?.value);
        expect(comVirgula?.value).toBe(new Decimal(valor).toFixed());
        expect(classify({ type: 'NUMERIC', value: comVirgula?.value ?? '' }, limites)).toBe(
          classify({ type: 'NUMERIC', value: valor }, limites),
        );
      }),
    );
  });
});
