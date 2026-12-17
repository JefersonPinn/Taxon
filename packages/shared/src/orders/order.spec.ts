import { describe, expect, it } from 'vitest';
import {
  cancelOrderRequestSchema,
  createOrderRequestSchema,
  orderListQuerySchema,
} from './order.js';

const id = (n: number) => `0193b6a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PEDIDO = {
  clinicId: id(1),
  clinicBranchId: id(2),
  patientId: id(3),
  requestingVetUserId: id(4),
  processingLabUnitId: id(5),
  examIds: [id(6), id(7)],
};

describe('createOrderRequestSchema', () => {
  it('aceita o pedido mínimo com prioridade ROTINA e sem histórico clínico', () => {
    expect(createOrderRequestSchema.parse(PEDIDO)).toEqual({ ...PEDIDO, priority: 'ROTINA' });
  });

  it('aceita urgente e histórico clínico aparado', () => {
    expect(
      createOrderRequestSchema.parse({
        ...PEDIDO,
        priority: 'URGENTE',
        clinicalHistory: '  Vômito há 2 dias  ',
      }),
    ).toMatchObject({ priority: 'URGENTE', clinicalHistory: 'Vômito há 2 dias' });
  });

  it('[RN-ORD-03] exige o vet solicitante', () => {
    const semVet: Partial<typeof PEDIDO> = { ...PEDIDO };
    delete semVet.requestingVetUserId;

    expect(createOrderRequestSchema.safeParse(semVet).success).toBe(false);
  });

  it('recusa exame repetido apontando o campo', () => {
    const r = createOrderRequestSchema.safeParse({ ...PEDIDO, examIds: [id(6), id(6)] });

    expect(r.error?.issues).toMatchObject([
      { path: ['examIds'], message: 'O mesmo exame aparece mais de uma vez no pedido.' },
    ]);
  });

  it.each([
    ['sem exames', { examIds: [] }],
    ['exames demais', { examIds: Array.from({ length: 51 }, (_, i) => id(100 + i)) }],
    ['exame malformado', { examIds: ['x'] }],
    ['prioridade desconhecida', { priority: 'EMERGENCIA' }],
    ['histórico vazio', { clinicalHistory: '  ' }],
    ['histórico longo', { clinicalHistory: 'a'.repeat(2001) }],
    ['campo desconhecido', { status: 'CONCLUIDO' }],
  ])('recusa %s', (_caso, extra) => {
    expect(createOrderRequestSchema.safeParse({ ...PEDIDO, ...extra }).success).toBe(false);
  });
});

describe('cancelOrderRequestSchema', () => {
  it('[RN-ORD-08] exige motivo, aparado', () => {
    expect(cancelOrderRequestSchema.parse({ reason: '  Clínica desistiu  ' })).toEqual({
      reason: 'Clínica desistiu',
    });
    expect(cancelOrderRequestSchema.safeParse({ reason: ' ' }).success).toBe(false);
    expect(cancelOrderRequestSchema.safeParse({}).success).toBe(false);
    expect(cancelOrderRequestSchema.safeParse({ reason: 'a'.repeat(501) }).success).toBe(false);
  });
});

describe('orderListQuerySchema', () => {
  it('filtra por situação, clínica e unidade, com paginação', () => {
    expect(
      orderListQuerySchema.parse({ status: 'SOLICITADO', clinicId: id(1), labUnitId: id(5) }),
    ).toEqual({ status: 'SOLICITADO', clinicId: id(1), labUnitId: id(5), limit: 50 });
  });

  it('recusa situação desconhecida', () => {
    expect(orderListQuerySchema.safeParse({ status: 'PRONTO' }).success).toBe(false);
  });
});
