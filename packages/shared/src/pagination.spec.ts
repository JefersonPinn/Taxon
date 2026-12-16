import { describe, expect, it } from 'vitest';
import { pageQuerySchema } from './pagination.js';

describe('pageQuerySchema', () => {
  const CURSOR = '0190a000-0000-7000-8000-000000000001';

  it('usa limite 50 quando não informado', () => {
    expect(pageQuerySchema.parse({})).toEqual({ limit: 50 });
  });

  it('converte o limite vindo da query string', () => {
    expect(pageQuerySchema.parse({ limit: '2', cursor: CURSOR })).toEqual({
      limit: 2,
      cursor: CURSOR,
    });
  });

  it.each([
    ['limite zero', { limit: '0' }],
    ['limite acima de 200', { limit: '201' }],
    ['limite fracionário', { limit: '1.5' }],
    ['cursor que não é uuid', { cursor: 'abc' }],
    ['parâmetro desconhecido', { tenantId: 'x' }],
  ])('recusa %s', (_caso, query) => {
    expect(pageQuerySchema.safeParse(query).success).toBe(false);
  });
});
