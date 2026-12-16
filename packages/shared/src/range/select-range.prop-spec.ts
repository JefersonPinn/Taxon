import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AnalyteId, ReferenceRangeId, SpeciesId } from '../domain/ids.js';
import { selectRange, type ReferenceRange } from './select-range.js';

const CAO = 'sp-cao' as SpeciesId;
const ANALITO = 'an-x' as AnalyteId;
const AT = new Date('2025-06-01T00:00:00Z');

const faixasAdjacentes = (cortes: readonly number[]): readonly ReferenceRange[] => {
  const limites = [...new Set(cortes)].sort((a, b) => a - b);
  const bordas: readonly (number | null)[] = [null, ...limites, null];
  return bordas.slice(0, -1).map((min, i) => ({
    id: `rr-${String(i)}` as ReferenceRangeId,
    analyteId: ANALITO,
    speciesId: CAO,
    sex: 'ANY',
    minAgeMonths: min,
    maxAgeMonths: bordas[i + 1] ?? null,
    optimalMin: null,
    optimalMax: null,
    criticalMin: null,
    criticalMax: null,
    referenceText: null,
    validFrom: new Date('2020-01-01T00:00:00Z'),
    validTo: null,
  }));
};

describe('[RN-RANGE-05] idade (propriedade)', () => {
  it('em faixas adjacentes, toda idade cai na única faixa com min ≤ idade < max', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 240 }), { minLength: 1, maxLength: 6 }),
        fc.integer({ min: 0, max: 300 }),
        (cortes, idade) => {
          const faixas = faixasAdjacentes(cortes);
          const escolhida = selectRange(faixas, {
            analyteId: ANALITO,
            speciesId: CAO,
            sex: 'M',
            ageMonths: idade,
            at: AT,
          });
          const contem = faixas.filter(
            (f) =>
              (f.minAgeMonths === null || f.minAgeMonths <= idade) &&
              (f.maxAgeMonths === null || idade < f.maxAgeMonths),
          );

          expect(contem).toHaveLength(1);
          expect(escolhida).toBe(contem[0]);
        },
      ),
    );
  });
});
