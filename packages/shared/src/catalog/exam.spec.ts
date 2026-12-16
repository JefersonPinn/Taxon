import { describe, expect, it } from 'vitest';
import { createExamRequestSchema, updateExamRequestSchema } from './exam.js';

const ID_A = '01890000-0000-7000-8000-000000000001';
const ID_B = '01890000-0000-7000-8000-000000000002';

const base = {
  code: ' hemo ',
  name: ' Hemograma ',
  sampleTypeId: ID_A,
  turnaroundHours: 24,
  analytes: [{ analyteId: ID_A }, { analyteId: ID_B, section: ' Leucograma ' }],
};

describe('createExamRequestSchema', () => {
  it('normaliza código, nome e seção e aplica os padrões', () => {
    expect(createExamRequestSchema.parse(base)).toEqual({
      code: 'HEMO',
      name: 'Hemograma',
      sampleTypeId: ID_A,
      turnaroundHours: 24,
      urgentFactor: '1',
      isNotifiable: false,
      analytes: [{ analyteId: ID_A }, { analyteId: ID_B, section: 'Leucograma' }],
    });
  });

  it.each(['1', '1.5', '2.25', '10', '99.99'])('aceita fator de urgência %s', (urgentFactor) => {
    expect(createExamRequestSchema.parse({ ...base, urgentFactor }).urgentFactor).toBe(
      urgentFactor,
    );
  });

  it.each([
    ['código vazio', { code: ' ' }],
    ['código longo demais', { code: 'X'.repeat(31) }],
    ['nome vazio', { name: ' ' }],
    ['tipo de amostra que não é uuid', { sampleTypeId: 'x' }],
    ['prazo zero', { turnaroundHours: 0 }],
    ['prazo fracionário', { turnaroundHours: 1.5 }],
    ['fator abaixo de 1', { urgentFactor: '0.99' }],
    ['fator numérico em vez de texto', { urgentFactor: 1.5 }],
    ['fator com três casas', { urgentFactor: '1.255' }],
    ['fator acima de 99.99', { urgentFactor: '100' }],
    ['fator com vírgula', { urgentFactor: '1,5' }],
    ['fator com zero à esquerda', { urgentFactor: '01.5' }],
    ['fator com texto antes', { urgentFactor: 'x1' }],
    ['fator com texto depois', { urgentFactor: '1x' }],
    ['sem analitos', { analytes: [] }],
    ['analito repetido', { analytes: [{ analyteId: ID_A }, { analyteId: ID_A }] }],
    ['seção vazia', { analytes: [{ analyteId: ID_A, section: ' ' }] }],
    ['campo desconhecido', { tenantId: ID_A }],
  ])('recusa %s', (_caso, alteracao) => {
    expect(createExamRequestSchema.safeParse({ ...base, ...alteracao }).success).toBe(false);
  });
});

describe('updateExamRequestSchema', () => {
  it('aceita alteração parcial, com código normalizado', () => {
    expect(updateExamRequestSchema.parse({ code: ' hemo ', urgentFactor: '2' })).toEqual({
      code: 'HEMO',
      urgentFactor: '2',
    });
  });

  it.each([
    ['corpo vazio', {}],
    ['código vazio', { code: ' ' }],
    ['analitos vazios', { analytes: [] }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateExamRequestSchema.safeParse(corpo).success).toBe(false);
  });
});
