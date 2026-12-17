import { describe, expect, it } from 'vitest';
import {
  createClinicBranchRequestSchema,
  createClinicRequestSchema,
  updateClinicBranchRequestSchema,
  updateClinicRequestSchema,
} from './clinic.js';

const clinica = { legalName: ' Clínica Vet Ltda ', tradeName: ' Vet Center ' };

describe('createClinicRequestSchema', () => {
  it('aplica os modos padrão de faturamento e cabeçalho', () => {
    expect(createClinicRequestSchema.parse(clinica)).toEqual({
      legalName: 'Clínica Vet Ltda',
      tradeName: 'Vet Center',
      billingMode: 'CONSOLIDATED',
      defaultHeaderMode: 'LAB_DEFAULT',
    });
  });

  it('aceita CNPJ e modos explícitos', () => {
    expect(
      createClinicRequestSchema.parse({
        ...clinica,
        cnpj: '11.222.333/0001-81',
        billingMode: 'BY_BRANCH',
        defaultHeaderMode: 'CO_BRANDED',
      }),
    ).toMatchObject({
      cnpj: '11222333000181',
      billingMode: 'BY_BRANCH',
      defaultHeaderMode: 'CO_BRANDED',
    });
  });

  it.each([
    ['sem razão social', { legalName: undefined }],
    ['nome fantasia vazio', { tradeName: ' ' }],
    ['razão social longa demais', { legalName: 'x'.repeat(201) }],
    ['nome fantasia longo demais', { tradeName: 'x'.repeat(201) }],
    ['CNPJ inválido', { cnpj: '11222333000182' }],
    ['modo de faturamento desconhecido', { billingMode: 'MENSAL' }],
    ['modo de cabeçalho desconhecido', { defaultHeaderMode: 'NENHUM' }],
    ['tabela de preço, que ainda não tem cadastro', { priceTableId: 'x' }],
  ])('recusa %s', (_caso, mudanca) => {
    expect(createClinicRequestSchema.safeParse({ ...clinica, ...mudanca }).success).toBe(false);
  });
});

describe('updateClinicRequestSchema', () => {
  it('aceita alteração parcial sem aplicar padrões', () => {
    expect(updateClinicRequestSchema.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it.each([[{ priceTableId: '0193b6a0-0000-7000-8000-000000000001' }], [{ priceTableId: null }]])(
    'aceita definir ou tirar a tabela de preço da clínica: %o',
    (corpo) => {
      expect(updateClinicRequestSchema.parse(corpo)).toEqual(corpo);
    },
  );

  it.each([
    ['corpo vazio', {}],
    ['tabela de preço malformada', { priceTableId: 'x' }],
    ['razão social vazia', { legalName: '' }],
    ['razão social nula', { legalName: null }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateClinicRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('createClinicBranchRequestSchema', () => {
  it('normaliza os contatos e deixa o cabeçalho herdado quando ausente', () => {
    expect(
      createClinicBranchRequestSchema.parse({
        name: ' Matriz ',
        phone: '(11) 98888-7777',
        email: ' Contato@Vet.com ',
      }),
    ).toEqual({ name: 'Matriz', phone: '11988887777', email: 'contato@vet.com' });
  });

  it('aceita cabeçalho próprio ou nulo (herda o da clínica)', () => {
    expect(
      createClinicBranchRequestSchema.parse({ name: 'Matriz', headerMode: 'CLINIC_TOP' })
        .headerMode,
    ).toBe('CLINIC_TOP');
    expect(
      createClinicBranchRequestSchema.parse({ name: 'Matriz', headerMode: null }).headerMode,
    ).toBeNull();
  });

  it.each([
    ['sem nome', { name: undefined }],
    ['nome longo demais', { name: 'x'.repeat(101) }],
    ['e-mail inválido', { email: 'contato' }],
    ['modo de cabeçalho desconhecido', { headerMode: 'NENHUM' }],
    ['clínica no corpo, que vem da rota', { clinicId: 'x' }],
  ])('recusa %s', (_caso, mudanca) => {
    expect(createClinicBranchRequestSchema.safeParse({ name: 'Matriz', ...mudanca }).success).toBe(
      false,
    );
  });
});

describe('updateClinicBranchRequestSchema', () => {
  it('aceita alteração parcial', () => {
    expect(updateClinicBranchRequestSchema.parse({ email: null })).toEqual({ email: null });
  });

  it.each([
    ['corpo vazio', {}],
    ['nome nulo', { name: null }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateClinicBranchRequestSchema.safeParse(corpo).success).toBe(false);
  });
});
