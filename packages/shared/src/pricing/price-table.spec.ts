import { describe, expect, it } from 'vitest';
import {
  createPriceTableRequestSchema,
  moneySchema,
  priceItemListQuerySchema,
  setPriceRequestSchema,
  updatePriceTableRequestSchema,
} from './price-table.js';

const ID = '0193b6a0-0000-7000-8000-000000000001';

describe('moneySchema', () => {
  it.each([
    ['0', '0.00'],
    ['12', '12.00'],
    ['12.5', '12.50'],
    [' 1234567890.99 ', '1234567890.99'],
  ])('normaliza %s para %s, sempre com 2 casas', (entrada, saida) => {
    expect(moneySchema.parse(entrada)).toBe(saida);
  });

  it.each([
    ['negativo', '-1'],
    ['3 casas decimais', '1.005'],
    ['vírgula', '1,50'],
    ['mais de 10 dígitos inteiros', '12345678901'],
    ['vazio', ''],
    ['número em vez de texto', 12],
  ])('recusa %s', (_caso, valor) => {
    expect(moneySchema.safeParse(valor).success).toBe(false);
  });
});

describe('createPriceTableRequestSchema', () => {
  it('aceita nome e, por padrão, não é a tabela padrão', () => {
    expect(createPriceTableRequestSchema.parse({ name: ' Tabela 2027 ' })).toEqual({
      name: 'Tabela 2027',
      isDefault: false,
    });
  });

  it.each([
    ['nome vazio', { name: ' ' }],
    ['nome longo demais', { name: 'x'.repeat(101) }],
    ['campo desconhecido', { name: 'A', clinicId: ID }],
  ])('recusa %s', (_caso, corpo) => {
    expect(createPriceTableRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('updatePriceTableRequestSchema', () => {
  it.each([[{ name: 'Nova' }], [{ isDefault: true }]])('aceita %o', (corpo) => {
    expect(updatePriceTableRequestSchema.parse(corpo)).toEqual(corpo);
  });

  it('tira os espaços das pontas do nome novo', () => {
    expect(updatePriceTableRequestSchema.parse({ name: ' Nova ' })).toEqual({ name: 'Nova' });
  });

  it.each([[{}], [{ name: ' ' }]])('recusa %o', (corpo) => {
    expect(updatePriceTableRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('setPriceRequestSchema', () => {
  it('aceita exame e preço, sem data de início', () => {
    expect(setPriceRequestSchema.parse({ examId: ID, price: '35.9' })).toEqual({
      examId: ID,
      price: '35.90',
    });
    expect(
      setPriceRequestSchema.safeParse({ examId: ID, price: '1', validFrom: '2020-01-01' }).success,
    ).toBe(false);
  });
});

describe('priceItemListQuerySchema', () => {
  it('lista só os vigentes por padrão; current=false mostra o histórico', () => {
    expect(priceItemListQuerySchema.parse({})).toEqual({ current: true, limit: 50 });
    expect(priceItemListQuerySchema.parse({ current: 'false' })).toEqual({
      current: false,
      limit: 50,
    });
    expect(priceItemListQuerySchema.parse({ current: 'true', examId: ID })).toEqual({
      current: true,
      examId: ID,
      limit: 50,
    });
    expect(priceItemListQuerySchema.safeParse({ current: 'sim' }).success).toBe(false);
  });
});
