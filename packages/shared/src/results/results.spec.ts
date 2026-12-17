import { describe, expect, it } from 'vitest';
import { enterResultsRequestSchema, returnItemRequestSchema } from './results.js';

const id = (n: number) => `0193b6a0-0000-7000-8000-${String(n).padStart(12, '0')}`;

describe('enterResultsRequestSchema', () => {
  it('aceita valores por analito; nulo apaga o resultado', () => {
    const corpo = {
      results: [
        { analyteId: id(1), value: '7,5' },
        { analyteId: id(2), value: null },
      ],
    };

    expect(enterResultsRequestSchema.parse(corpo)).toEqual(corpo);
  });

  it('recusa o mesmo analito duas vezes apontando o campo', () => {
    const r = enterResultsRequestSchema.safeParse({
      results: [
        { analyteId: id(1), value: '1' },
        { analyteId: id(1), value: '2' },
      ],
    });

    expect(r.error?.issues).toMatchObject([
      { path: ['results'], message: 'O mesmo analito aparece mais de uma vez.' },
    ]);
  });

  it.each([
    ['lista vazia', { results: [] }],
    ['valor longo demais', { results: [{ analyteId: id(1), value: 'x'.repeat(2001) }] }],
    ['analito malformado', { results: [{ analyteId: 'x', value: '1' }] }],
    ['campo extra', { results: [{ analyteId: id(1), value: '1', status: 'OK' }] }],
  ])('recusa %s', (_caso, corpo) => {
    expect(enterResultsRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('[RN-ITEM-05] devolução exige motivo', () => {
  it('aceita motivo aparado e recusa em branco', () => {
    expect(returnItemRequestSchema.parse({ reason: ' Rever plaquetas ' })).toEqual({
      reason: 'Rever plaquetas',
    });
    expect(returnItemRequestSchema.safeParse({ reason: '  ' }).success).toBe(false);
  });
});
