import { describe, expect, it } from 'vitest';
import type { AnalyteId, ReferenceRangeId, SpeciesId } from '../domain/ids.js';
import { selectRange, type RangeQuery, type ReferenceRange } from './select-range.js';

const CAO = 'sp-cao' as SpeciesId;
const GATO = 'sp-gato' as SpeciesId;
const HEMACIAS = 'an-hemacias' as AnalyteId;
const DESDE = new Date('2025-01-01T00:00:00Z');
const AGORA = new Date('2025-06-01T12:00:00Z');

let seq = 0;
const aRange = (over: Partial<ReferenceRange> = {}): ReferenceRange => ({
  id: `rr-${String(++seq)}` as ReferenceRangeId,
  analyteId: HEMACIAS,
  speciesId: CAO,
  sex: 'ANY',
  minAgeMonths: null,
  maxAgeMonths: null,
  optimalMin: '5.5',
  optimalMax: '8.5',
  criticalMin: null,
  criticalMax: null,
  referenceText: null,
  validFrom: DESDE,
  validTo: null,
  ...over,
});

const query = (over: Partial<RangeQuery> = {}): RangeQuery => ({
  analyteId: HEMACIAS,
  speciesId: CAO,
  sex: 'M',
  ageMonths: 24,
  at: AGORA,
  ...over,
});

describe('[RN-RANGE-03] sem faixa → SEM_REFERENCIA', () => {
  it('retorna null quando a espécie não tem faixa, mesmo havendo faixa de outra espécie', () => {
    const faixaGato = aRange({ speciesId: GATO });

    expect(selectRange([faixaGato], query({ speciesId: CAO }))).toBeNull();
  });

  it('retorna a faixa da espécie do paciente', () => {
    const faixaCao = aRange({ speciesId: CAO });
    const faixaGato = aRange({ speciesId: GATO });

    expect(selectRange([faixaGato, faixaCao], query({ speciesId: CAO }))).toBe(faixaCao);
  });

  it('ignora faixa de outro analito', () => {
    const outroAnalito = aRange({ analyteId: 'an-leucocitos' as AnalyteId });

    expect(selectRange([outroAnalito], query())).toBeNull();
  });
});

describe('[RN-RANGE-04] prioridade de sexo', () => {
  it('paciente F com faixas F e ANY usa a faixa F', () => {
    const qualquer = aRange({ sex: 'ANY' });
    const femea = aRange({ sex: 'F' });

    expect(selectRange([qualquer, femea], query({ sex: 'F' }))).toBe(femea);
  });

  it('paciente F com só a faixa ANY usa a ANY', () => {
    const qualquer = aRange({ sex: 'ANY' });

    expect(selectRange([qualquer], query({ sex: 'F' }))).toBe(qualquer);
  });

  it('paciente M não usa faixa F', () => {
    const femea = aRange({ sex: 'F' });

    expect(selectRange([femea], query({ sex: 'M' }))).toBeNull();
  });

  it('paciente UNKNOWN usa só a faixa ANY', () => {
    const macho = aRange({ sex: 'M' });
    const qualquer = aRange({ sex: 'ANY' });

    expect(selectRange([macho, qualquer], query({ sex: 'UNKNOWN' }))).toBe(qualquer);
  });

  it('paciente UNKNOWN sem faixa ANY dá null', () => {
    const macho = aRange({ sex: 'M' });
    const femea = aRange({ sex: 'F' });

    expect(selectRange([macho, femea], query({ sex: 'UNKNOWN' }))).toBeNull();
  });
});

describe('[RN-RANGE-05] idade: limite inferior inclusivo, superior exclusivo', () => {
  const filhote = aRange({ minAgeMonths: 0, maxAgeMonths: 12 });
  const adulto = aRange({ minAgeMonths: 12, maxAgeMonths: null });

  it('idade igual ao limite inferior usa a faixa', () => {
    expect(selectRange([filhote, adulto], query({ ageMonths: 12 }))).toBe(adulto);
  });

  it('idade igual ao limite superior não usa a faixa', () => {
    expect(selectRange([filhote], query({ ageMonths: 12 }))).toBeNull();
  });

  it('idade abaixo do limite superior usa a faixa', () => {
    expect(selectRange([filhote, adulto], query({ ageMonths: 11 }))).toBe(filhote);
  });

  it('idade abaixo do limite inferior não usa a faixa', () => {
    expect(selectRange([adulto], query({ ageMonths: 11 }))).toBeNull();
  });

  it('idade desconhecida usa só a faixa sem limites de idade', () => {
    const semIdade = aRange({ minAgeMonths: null, maxAgeMonths: null });

    expect(selectRange([filhote, adulto, semIdade], query({ ageMonths: null }))).toBe(semIdade);
  });

  it('idade desconhecida não usa faixa com só um limite de idade', () => {
    const ateUmAno = aRange({ minAgeMonths: null, maxAgeMonths: 12 });

    expect(selectRange([adulto, ateUmAno], query({ ageMonths: null }))).toBeNull();
  });
});

describe('selectRange: vigência no instante `at`', () => {
  const ATE = new Date('2025-06-01T12:00:00Z');

  it('usa a faixa a partir do valid_from (inclusivo)', () => {
    const faixa = aRange({ validFrom: AGORA });

    expect(selectRange([faixa], query({ at: AGORA }))).toBe(faixa);
  });

  it('ignora faixa que ainda não entrou em vigor', () => {
    const futura = aRange({ validFrom: new Date('2025-07-01T00:00:00Z') });

    expect(selectRange([futura], query({ at: AGORA }))).toBeNull();
  });

  it('ignora faixa encerrada no instante `at` (valid_to exclusivo)', () => {
    const encerrada = aRange({ validTo: ATE });
    const nova = aRange({ validFrom: ATE });

    expect(selectRange([encerrada, nova], query({ at: ATE }))).toBe(nova);
  });

  it('usa faixa encerrada depois de `at`', () => {
    const encerrada = aRange({ validTo: new Date('2025-07-01T00:00:00Z') });

    expect(selectRange([encerrada], query({ at: AGORA }))).toBe(encerrada);
  });
});
