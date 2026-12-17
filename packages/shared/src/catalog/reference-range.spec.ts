import { describe, expect, it } from 'vitest';
import {
  createReferenceRangeRequestSchema,
  listReferenceRangesQuerySchema,
} from './reference-range.js';

const ID = '01890000-0000-7000-8000-000000000001';
const base = { analyteId: ID, speciesId: ID, sex: 'ANY' };

const valida = (extra: Record<string, unknown>) =>
  createReferenceRangeRequestSchema.safeParse({ ...base, ...extra }).success;

describe('createReferenceRangeRequestSchema', () => {
  it('aceita faixa completa e remove espaços do texto de referência', () => {
    expect(
      createReferenceRangeRequestSchema.parse({
        ...base,
        minAgeMonths: 0,
        maxAgeMonths: 12,
        criticalMin: '-1.5',
        optimalMin: '0',
        optimalMax: '8.5',
        criticalMax: '10',
        referenceText: ' até 8,5 ',
      }),
    ).toEqual({
      ...base,
      minAgeMonths: 0,
      maxAgeMonths: 12,
      criticalMin: '-1.5',
      optimalMin: '0',
      optimalMax: '8.5',
      criticalMax: '10',
      referenceText: 'até 8,5',
    });
  });

  it.each([
    ['só o limite inferior', { optimalMin: '5' }],
    ['só o limite superior', { optimalMax: '5' }],
    ['só o crítico superior', { criticalMax: '5' }],
    ['só o texto', { referenceText: 'Negativo' }],
    ['limite com várias casas decimais', { optimalMin: '0.125', optimalMax: '10.25' }],
    ['só idade mínima', { minAgeMonths: 24, optimalMin: '1' }],
    ['só idade máxima', { maxAgeMonths: 12, optimalMin: '1' }],
    ['idade mínima nula com máxima', { minAgeMonths: null, maxAgeMonths: 12, optimalMin: '1' }],
    ['idade máxima nula com mínima', { minAgeMonths: 24, maxAgeMonths: null, optimalMin: '1' }],
    ['limites iguais', { criticalMin: '5', optimalMin: '5', optimalMax: '5', criticalMax: '6' }],
    ['crítico abaixo do ótimo máximo sem ótimo mínimo', { criticalMin: '1', optimalMax: '5' }],
  ])('aceita %s', (_caso, extra) => {
    expect(valida(extra)).toBe(true);
  });

  describe('[RN-RANGE-02] coerência dos limites', () => {
    it.each([
      ['crítico mínimo acima do ótimo mínimo', { criticalMin: '6', optimalMin: '5.5' }],
      ['ótimo mínimo acima do ótimo máximo', { optimalMin: '9', optimalMax: '8.5' }],
      ['ótimo máximo acima do crítico máximo', { optimalMax: '9', criticalMax: '8' }],
      ['crítico mínimo acima do ótimo máximo', { criticalMin: '9', optimalMax: '8' }],
      ['ótimo mínimo acima do crítico máximo', { optimalMin: '9', criticalMax: '8' }],
      ['críticos iguais', { criticalMin: '5', criticalMax: '5' }],
      ['comparação decimal, não textual', { optimalMin: '10', optimalMax: '9.5' }],
    ])('recusa %s', (_caso, extra) => {
      expect(valida(extra)).toBe(false);
    });
  });

  it.each([
    ['sem nenhum limite nem texto', {}],
    ['sexo desconhecido', { sex: 'UNKNOWN', optimalMin: '1' }],
    ['idade mínima negativa', { minAgeMonths: -1, optimalMin: '1' }],
    ['idade fracionária', { maxAgeMonths: 1.5, optimalMin: '1' }],
    ['idade máxima zero', { maxAgeMonths: 0, optimalMin: '1' }],
    ['idade mínima igual à máxima', { minAgeMonths: 12, maxAgeMonths: 12, optimalMin: '1' }],
    ['limite com vírgula', { optimalMin: '5,5' }],
    ['limite com texto antes', { optimalMin: 'x5' }],
    ['limite com texto depois', { optimalMin: '5x' }],
    ['limite terminado em ponto', { optimalMin: '5.' }],
    ['limite numérico', { optimalMin: 5 }],
    ['texto de referência vazio', { referenceText: ' ' }],
    ['data de início', { optimalMin: '1', validFrom: '2020-01-01' }],
    ['analito que não é uuid', { analyteId: 'x', optimalMin: '1' }],
  ])('recusa %s', (_caso, extra) => {
    expect(valida(extra)).toBe(false);
  });

  it.each([
    [
      'idades fora de ordem',
      { minAgeMonths: 12, maxAgeMonths: 6, optimalMin: '1' },
      ['maxAgeMonths'],
      'A idade máxima deve ser maior que a mínima.',
    ],
    [
      'limites fora de ordem',
      { optimalMin: '9', optimalMax: '8' },
      ['criticalMin'],
      'Os limites devem crescer: crítico mínimo ≤ ótimo mínimo ≤ ótimo máximo ≤ crítico máximo, com críticos diferentes.',
    ],
    [
      'nada informado',
      {},
      ['referenceText'],
      'Informe ao menos um limite ou o texto de referência.',
    ],
  ])('aponta o campo e explica o erro de %s', (_caso, extra, path, message) => {
    const resultado = createReferenceRangeRequestSchema.safeParse({ ...base, ...extra });

    expect(resultado.error?.issues.map((i) => ({ path: i.path, message: i.message }))).toEqual([
      { path, message },
    ]);
  });
});

describe('listReferenceRangesQuerySchema', () => {
  it('converte os filtros da query string', () => {
    expect(
      listReferenceRangesQuerySchema.parse({ analyteId: ID, current: 'true', limit: '10' }),
    ).toEqual({ analyteId: ID, current: true, limit: 10 });
    expect(listReferenceRangesQuerySchema.parse({ current: 'false' })).toEqual({
      current: false,
      limit: 50,
    });
  });

  it.each([
    ['analito inválido', { analyteId: 'x' }],
    ['espécie inválida', { speciesId: 'x' }],
    ['current inválido', { current: 'talvez' }],
    ['filtro desconhecido', { sex: 'M' }],
  ])('recusa %s', (_caso, query) => {
    expect(listReferenceRangesQuerySchema.safeParse(query).success).toBe(false);
  });
});
