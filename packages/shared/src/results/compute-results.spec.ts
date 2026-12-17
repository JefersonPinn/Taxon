import { describe, expect, it } from 'vitest';
import type { AnalyteId, ReferenceRangeId, SpeciesId } from '../domain/ids.js';
import type { ReferenceRange } from '../range/select-range.js';
import { computeResults, missingRequired, type WorksheetAnalyte } from './compute-results.js';

const A = (s: string) => s as AnalyteId;
const CAO = 'cao' as SpeciesId;
const GATO = 'gato' as SpeciesId;
const AGORA = new Date('2026-06-01T12:00:00Z');

const analito = (id: string, extra: Partial<WorksheetAnalyte> = {}): WorksheetAnalyte => ({
  id: A(id),
  code: id.toUpperCase(),
  resultType: 'NUMERIC',
  qualitativeOptions: null,
  formula: null,
  isRequired: true,
  ...extra,
});

const faixa = (analyteId: string, extra: Partial<ReferenceRange> = {}): ReferenceRange => ({
  id: `r-${analyteId}` as ReferenceRangeId,
  analyteId: A(analyteId),
  speciesId: CAO,
  sex: 'ANY',
  minAgeMonths: null,
  maxAgeMonths: null,
  optimalMin: '5.5',
  optimalMax: '8.5',
  criticalMin: '3',
  criticalMax: '10',
  referenceText: null,
  validFrom: new Date('2026-01-01T00:00:00Z'),
  validTo: null,
  ...extra,
});

const PACIENTE = { speciesId: CAO, sex: 'M' as const, ageMonths: 24, at: AGORA };

const HT = analito('ht');
const HEM = analito('hem');
const VCM = analito('vcm', { resultType: 'CALCULATED', formula: '{HT}/{HEM}*10' });
const ASPECTO = analito('aspecto', {
  resultType: 'QUALITATIVE',
  qualitativeOptions: [
    { label: 'Límpido', isNormal: true },
    { label: 'Turvo', isNormal: false },
  ],
});
const OBS = analito('obs', { resultType: 'TEXT', isRequired: false });

const entradas = (pares: Record<string, string>) =>
  new Map(Object.entries(pares).map(([k, v]) => [A(k), v]));

describe('cálculo dos resultados da bancada', () => {
  it('classifica o numérico pela faixa da espécie, guardando o valor digitado', () => {
    const r = computeResults([HT], entradas({ ht: '9,2' }), [faixa('ht')], PACIENTE);

    expect(r.problems).toEqual([]);
    expect(r.results).toEqual([
      {
        analyteId: 'ht',
        valueRaw: '9,2',
        valueNumeric: '9.2',
        valueOption: null,
        valueText: null,
        rangeStatus: 'ACIMA',
        range: faixa('ht'),
      },
    ]);
  });

  it('[RN-RANGE-03] sem faixa da espécie é SEM_REFERENCIA, mesmo com faixa de outra espécie', () => {
    const r = computeResults(
      [HT],
      entradas({ ht: '7' }),
      [faixa('ht', { speciesId: GATO })],
      PACIENTE,
    );

    expect(r.results.map((x) => [x.rangeStatus, x.range])).toEqual([['SEM_REFERENCIA', null]]);
  });

  it('resolve o calculado quando os insumos existem', () => {
    const r = computeResults([HT, HEM, VCM], entradas({ ht: '45', hem: '6' }), [], PACIENTE);

    expect(r.results.find((x) => x.analyteId === VCM.id)).toMatchObject({
      valueRaw: '75',
      valueNumeric: '75',
    });
    expect(r.pending).toEqual([]);
  });

  it('calculado sem insumo ou com divisão por zero fica pendente', () => {
    const semInsumo = computeResults([HT, HEM, VCM], entradas({ ht: '45' }), [], PACIENTE);
    const divZero = computeResults([HT, HEM, VCM], entradas({ ht: '45', hem: '0' }), [], PACIENTE);

    expect(semInsumo.pending).toEqual([VCM.id]);
    expect(divZero.pending).toEqual([VCM.id]);
    expect(divZero.results.map((x) => x.analyteId)).toEqual([HT.id, HEM.id]);
  });

  it('calculado que depende de outro calculado resolve em cadeia', () => {
    const dobro = analito('dobro', { resultType: 'CALCULATED', formula: '{VCM}*2' });

    const r = computeResults([dobro, HT, HEM, VCM], entradas({ ht: '45', hem: '6' }), [], PACIENTE);

    expect(r.results.find((x) => x.analyteId === dobro.id)?.valueNumeric).toBe('150');
  });

  it('qualitativo usa a opção cadastrada: normal é OK, anormal é ALTERADO', () => {
    const normal = computeResults([ASPECTO], entradas({ aspecto: 'Límpido' }), [], PACIENTE);
    const anormal = computeResults([ASPECTO], entradas({ aspecto: ' Turvo ' }), [], PACIENTE);

    expect(normal.results[0]).toMatchObject({ valueOption: 'Límpido', rangeStatus: 'OK' });
    expect(anormal.results[0]).toMatchObject({
      valueRaw: 'Turvo',
      valueOption: 'Turvo',
      rangeStatus: 'ALTERADO',
    });
  });

  it('texto é NAO_APLICAVEL e guarda o texto aparado', () => {
    const r = computeResults([OBS], entradas({ obs: '  Amostra lipêmica ' }), [], PACIENTE);

    expect(r.results[0]).toMatchObject({
      valueRaw: 'Amostra lipêmica',
      valueText: 'Amostra lipêmica',
      valueNumeric: null,
      rangeStatus: 'NAO_APLICAVEL',
    });
  });

  it('aponta valor inválido, opção inexistente, calculado digitado e analito fora do exame', () => {
    const r = computeResults(
      [HT, ASPECTO, VCM],
      entradas({ ht: 'abc', aspecto: 'Verde', vcm: '80', outro: '1' }),
      [],
      PACIENTE,
    );

    expect(r.problems).toEqual([
      { analyteId: 'ht', code: 'RESULT_VALUE_INVALID' },
      { analyteId: 'aspecto', code: 'RESULT_VALUE_INVALID' },
      { analyteId: 'vcm', code: 'RESULT_CALCULATED_READONLY' },
      { analyteId: 'outro', code: 'RESULT_ANALYTE_UNKNOWN' },
    ]);
    expect(r.results).toEqual([]);
  });

  it('valor em branco conta como não preenchido', () => {
    const r = computeResults([HT, OBS], entradas({ ht: '  ', obs: '' }), [], PACIENTE);

    expect(r.results).toEqual([]);
    expect(r.problems).toEqual([]);
  });
});

describe('[RN-ITEM-03] completude para submeter', () => {
  it('lista os obrigatórios sem resultado, incluindo calculado pendente; opcional não conta', () => {
    const r = computeResults([HT, HEM, VCM, OBS], entradas({ ht: '45' }), [], PACIENTE);

    expect(missingRequired([HT, HEM, VCM, OBS], r.results)).toEqual([HEM.id, VCM.id]);
  });

  it('completo quando todos os obrigatórios têm resultado', () => {
    const r = computeResults([HT, HEM, VCM, OBS], entradas({ ht: '45', hem: '6' }), [], PACIENTE);

    expect(missingRequired([HT, HEM, VCM, OBS], r.results)).toEqual([]);
  });
});
