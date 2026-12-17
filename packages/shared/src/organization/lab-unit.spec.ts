import { describe, expect, it } from 'vitest';
import { createLabUnitRequestSchema, updateLabUnitRequestSchema } from './lab-unit.js';

describe('createLabUnitRequestSchema', () => {
  it('normaliza o código para maiúsculas e aceita os opcionais ausentes', () => {
    expect(createLabUnitRequestSchema.parse({ code: ' cen1 ', name: ' Central ' })).toEqual({
      code: 'CEN1',
      name: 'Central',
    });
  });

  it('aceita CNPJ, registro no CRMV, endereço e telefone, ou nulos', () => {
    const corpo = {
      code: 'CEN',
      name: 'Central',
      cnpj: '11.222.333/0001-81',
      crmvRegistration: ' CRMV-SP 1234 ',
      phone: '(11) 3333-4444',
    };
    expect(createLabUnitRequestSchema.parse(corpo)).toMatchObject({
      cnpj: '11222333000181',
      crmvRegistration: 'CRMV-SP 1234',
      phone: '1133334444',
    });
    expect(
      createLabUnitRequestSchema.parse({
        code: 'CEN',
        name: 'Central',
        cnpj: null,
        crmvRegistration: null,
        address: null,
        phone: null,
      }),
    ).toMatchObject({ cnpj: null, crmvRegistration: null, address: null, phone: null });
  });

  it.each([
    ['código com hífen, que separa as partes do código da amostra', { code: 'CEN-1' }],
    ['código com acento', { code: 'SÃO' }],
    ['código longo demais', { code: 'A'.repeat(11) }],
    ['código vazio', { code: ' ' }],
    ['nome vazio', { name: ' ' }],
    ['nome longo demais', { name: 'x'.repeat(101) }],
    ['CNPJ inválido', { cnpj: '11222333000182' }],
    ['registro no CRMV vazio', { crmvRegistration: '' }],
    ['registro no CRMV longo demais', { crmvRegistration: 'x'.repeat(51) }],
    ['endereço incompleto', { address: { cep: '01310100' } }],
    ['campo desconhecido', { logoFileId: 'x' }],
  ])('recusa %s', (_caso, mudanca) => {
    expect(
      createLabUnitRequestSchema.safeParse({ code: 'CEN', name: 'Central', ...mudanca }).success,
    ).toBe(false);
  });
});

describe('updateLabUnitRequestSchema', () => {
  it('aceita alteração parcial', () => {
    expect(updateLabUnitRequestSchema.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it.each([
    ['corpo vazio', {}],
    ['código, que é imutável', { code: 'OUTRO' }],
    ['nome vazio', { name: '' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateLabUnitRequestSchema.safeParse(corpo).success).toBe(false);
  });
});
