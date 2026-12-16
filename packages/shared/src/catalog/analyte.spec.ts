import { describe, expect, it } from 'vitest';
import { createAnalyteRequestSchema, updateAnalyteRequestSchema } from './analyte.js';

const base = { code: 'hb', name: ' Hemoglobina ' };

describe('createAnalyteRequestSchema', () => {
  it('normaliza código e nome e aplica os padrões do numérico', () => {
    expect(createAnalyteRequestSchema.parse({ ...base, resultType: 'NUMERIC' })).toEqual({
      code: 'HB',
      name: 'Hemoglobina',
      resultType: 'NUMERIC',
      decimals: 2,
      isNotifiable: false,
    });
  });

  it('aceita calculado com fórmula, que é guardada sem espaços nas bordas', () => {
    expect(
      createAnalyteRequestSchema.parse({ ...base, resultType: 'CALCULATED', formula: ' {HT} ' }),
    ).toMatchObject({ resultType: 'CALCULATED', formula: '{HT}', decimals: 2 });
  });

  it('aceita qualitativo com opções distintas', () => {
    const qualitativeOptions = [
      { label: ' Negativo ', isNormal: true },
      { label: 'Positivo', isNormal: false },
    ];

    expect(
      createAnalyteRequestSchema.parse({ ...base, resultType: 'QUALITATIVE', qualitativeOptions }),
    ).toMatchObject({
      qualitativeOptions: [
        { label: 'Negativo', isNormal: true },
        { label: 'Positivo', isNormal: false },
      ],
    });
  });

  it('remove espaços das bordas da unidade', () => {
    expect(
      createAnalyteRequestSchema.parse({ ...base, resultType: 'NUMERIC', unit: ' mg/dL ' }),
    ).toMatchObject({ unit: 'mg/dL' });
  });

  it('aceita texto só com os campos comuns', () => {
    expect(
      createAnalyteRequestSchema.parse({ ...base, resultType: 'TEXT', methodology: ' Visual ' }),
    ).toEqual({
      code: 'HB',
      name: 'Hemoglobina',
      resultType: 'TEXT',
      methodology: 'Visual',
      isNotifiable: false,
    });
  });

  it.each([
    ['tipo desconhecido', { ...base, resultType: 'IMAGEM' }],
    ['código inválido', { ...base, code: '4T', resultType: 'NUMERIC' }],
    ['nome vazio', { ...base, name: ' ', resultType: 'NUMERIC' }],
    ['unidade vazia', { ...base, resultType: 'NUMERIC', unit: ' ' }],
    ['unidade longa demais', { ...base, resultType: 'NUMERIC', unit: 'x'.repeat(31) }],
    ['casas decimais acima de 6', { ...base, resultType: 'NUMERIC', decimals: 7 }],
    ['casas decimais negativas', { ...base, resultType: 'NUMERIC', decimals: -1 }],
    ['casas decimais fracionárias', { ...base, resultType: 'NUMERIC', decimals: 1.5 }],
    ['fórmula em numérico', { ...base, resultType: 'NUMERIC', formula: '{A}' }],
    ['calculado sem fórmula', { ...base, resultType: 'CALCULATED' }],
    ['fórmula vazia', { ...base, resultType: 'CALCULATED', formula: ' ' }],
    ['qualitativo sem opções', { ...base, resultType: 'QUALITATIVE', qualitativeOptions: [] }],
    [
      'opções repetidas sem diferenciar maiúsculas',
      {
        ...base,
        resultType: 'QUALITATIVE',
        qualitativeOptions: [
          { label: 'Negativo', isNormal: true },
          { label: 'negativo ', isNormal: false },
        ],
      },
    ],
    [
      'opção sem marca de normal',
      { ...base, resultType: 'QUALITATIVE', qualitativeOptions: [{ label: 'Negativo' }] },
    ],
    ['unidade em texto', { ...base, resultType: 'TEXT', unit: 'mg' }],
    ['campo desconhecido', { ...base, resultType: 'NUMERIC', tenantId: 'x' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(createAnalyteRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('updateAnalyteRequestSchema', () => {
  it('aceita alteração parcial', () => {
    expect(updateAnalyteRequestSchema.parse({ unit: null, decimals: 0 })).toEqual({
      unit: null,
      decimals: 0,
    });
  });

  it.each([
    ['corpo vazio', {}],
    ['código', { code: 'HB' }],
    ['tipo de resultado', { resultType: 'TEXT' }],
    ['fórmula nula', { formula: null }],
    ['opções vazias', { qualitativeOptions: [] }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateAnalyteRequestSchema.safeParse(corpo).success).toBe(false);
  });
});
