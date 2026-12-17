import { describe, expect, it } from 'vitest';
import { addressSchema, emailSchema, phoneSchema } from './contact.js';

const endereco = {
  cep: ' 01310-100 ',
  street: ' Avenida Paulista ',
  number: '1000',
  district: 'Bela Vista',
  city: 'São Paulo',
  uf: ' sp ',
};

describe('addressSchema', () => {
  it('normaliza CEP e UF e remove espaços das bordas', () => {
    expect(addressSchema.parse(endereco)).toEqual({
      cep: '01310100',
      street: 'Avenida Paulista',
      number: '1000',
      district: 'Bela Vista',
      city: 'São Paulo',
      uf: 'SP',
    });
  });

  it('aceita complemento opcional ou nulo', () => {
    expect(addressSchema.parse({ ...endereco, complement: ' Sala 2 ' }).complement).toBe('Sala 2');
    expect(addressSchema.parse({ ...endereco, complement: null }).complement).toBeNull();
  });

  it.each([
    ['CEP com 7 dígitos', { cep: '0131010' }],
    ['CEP com letra', { cep: '0131010A' }],
    ['CEP com 9 dígitos', { cep: '013101000' }],
    ['CEP com letra no início', { cep: 'A01310100' }],
    ['UF inexistente', { uf: 'XX' }],
    ['rua vazia', { street: ' ' }],
    ['rua longa demais', { street: 'x'.repeat(201) }],
    ['número longo demais', { number: 'x'.repeat(21) }],
    ['bairro longo demais', { district: 'x'.repeat(101) }],
    ['cidade longa demais', { city: 'x'.repeat(101) }],
    ['complemento vazio', { complement: '' }],
    ['complemento longo demais', { complement: 'x'.repeat(101) }],
    ['campo desconhecido', { country: 'BR' }],
  ])('recusa %s', (_caso, mudanca) => {
    expect(addressSchema.safeParse({ ...endereco, ...mudanca }).success).toBe(false);
  });

  it.each([['cep'], ['street'], ['number'], ['district'], ['city'], ['uf']])(
    'exige %s',
    (campo) => {
      const resto = Object.fromEntries(Object.entries(endereco).filter(([k]) => k !== campo));
      expect(addressSchema.safeParse(resto).success).toBe(false);
    },
  );
});

describe('phoneSchema', () => {
  it.each([
    ['fixo com máscara', '(11) 3333-4444', '1133334444'],
    ['celular com máscara', '(11) 98888-7777', '11988887777'],
    ['só dígitos', '1133334444', '1133334444'],
  ])('aceita %s e guarda só os dígitos', (_caso, entrada, guardado) => {
    expect(phoneSchema.parse(entrada)).toBe(guardado);
  });

  it.each([
    ['curto demais', '113333444'],
    ['longo demais', '119888877771'],
    ['com letra', '11 3333-444A'],
  ])('recusa %s', (_caso, entrada) => {
    expect(phoneSchema.safeParse(entrada).success).toBe(false);
  });
});

describe('emailSchema', () => {
  it('guarda em minúsculas e sem espaços', () => {
    expect(emailSchema.parse(' Contato@Clinica.COM.br ')).toBe('contato@clinica.com.br');
  });

  it.each([
    ['sem arroba', 'contato.clinica.com'],
    ['longo demais', `${'x'.repeat(250)}@a.com`],
  ])('recusa %s', (_caso, entrada) => {
    expect(emailSchema.safeParse(entrada).success).toBe(false);
  });
});
