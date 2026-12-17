import { describe, expect, it } from 'vitest';
import {
  createPatientRequestSchema,
  createTutorRequestSchema,
  patientListQuerySchema,
  tutorListQuerySchema,
  updatePatientRequestSchema,
  updateTutorRequestSchema,
} from './patient.js';

const ID = '0193b6a0-0000-7000-8000-000000000001';

describe('createTutorRequestSchema', () => {
  it('normaliza nome, telefone e e-mail; clínica e contatos são opcionais', () => {
    expect(
      createTutorRequestSchema.parse({
        name: ' Ana Souza ',
        phone: '(11) 98765-4321',
        email: ' Ana@Exemplo.COM ',
      }),
    ).toEqual({ name: 'Ana Souza', phone: '11987654321', email: 'ana@exemplo.com' });
  });

  it('aceita clínica, observação e contatos nulos', () => {
    const corpo = { clinicId: ID, name: 'Ana', phone: null, email: null, notes: 'Prefere ligação' };

    expect(createTutorRequestSchema.parse(corpo)).toEqual(corpo);
  });

  it.each([
    ['nome vazio', { name: ' ' }],
    ['nome longo', { name: 'a'.repeat(201) }],
    ['telefone curto', { name: 'Ana', phone: '1234' }],
    ['e-mail inválido', { name: 'Ana', email: 'ana' }],
    ['clínica malformada', { name: 'Ana', clinicId: 'x' }],
    ['observação longa', { name: 'Ana', notes: 'a'.repeat(2001) }],
    ['campo desconhecido', { name: 'Ana', cpf: '1' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(createTutorRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('updateTutorRequestSchema', () => {
  it('aceita alteração parcial, inclusive tirar um contato', () => {
    expect(updateTutorRequestSchema.parse({ phone: null })).toEqual({ phone: null });
  });

  it.each([
    ['corpo vazio', {}],
    ['troca de clínica', { clinicId: ID }],
    ['nome nulo', { name: null }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateTutorRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('createPatientRequestSchema', () => {
  const PACIENTE = { name: 'Rex', speciesId: ID, sex: 'M' };

  it('aplica idade não estimada por padrão e normaliza o microchip', () => {
    expect(
      createPatientRequestSchema.parse({ ...PACIENTE, name: ' Rex ', microchip: ' 9810 ab ' }),
    ).toEqual({ ...PACIENTE, microchip: '9810AB', birthDateIsEstimated: false });
  });

  it('aceita todos os campos opcionais', () => {
    const corpo = {
      ...PACIENTE,
      clinicId: ID,
      tutorId: null,
      breed: 'SRD',
      neutered: true,
      birthDate: '2020-02-29',
      birthDateIsEstimated: true,
      microchip: null,
      notes: null,
    };

    expect(createPatientRequestSchema.parse(corpo)).toEqual(corpo);
  });

  it.each([
    ['sexo desconhecido', { ...PACIENTE, sex: 'X' }],
    ['sem espécie', { name: 'Rex', sex: 'M' }],
    ['data inválida', { ...PACIENTE, birthDate: '2021-02-29' }],
    ['microchip longo', { ...PACIENTE, microchip: '1'.repeat(21) }],
    ['microchip vazio', { ...PACIENTE, microchip: ' ' }],
    ['nome longo', { ...PACIENTE, name: 'a'.repeat(101) }],
    ['raça longa', { ...PACIENTE, breed: 'a'.repeat(101) }],
  ])('recusa %s', (_caso, corpo) => {
    expect(createPatientRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('updatePatientRequestSchema', () => {
  it('aceita alteração parcial sem aplicar padrões', () => {
    expect(updatePatientRequestSchema.parse({ sex: 'F' })).toEqual({ sex: 'F' });
  });

  it.each([
    ['corpo vazio', {}],
    ['troca de clínica', { clinicId: ID }],
    ['espécie nula', { speciesId: null }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updatePatientRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('filtros de listagem', () => {
  it('aceitam clínica e, para pacientes, tutor', () => {
    expect(tutorListQuerySchema.parse({ clinicId: ID })).toEqual({ clinicId: ID, limit: 50 });
    expect(patientListQuerySchema.parse({ clinicId: ID, tutorId: ID })).toEqual({
      clinicId: ID,
      tutorId: ID,
      limit: 50,
    });
  });
});
