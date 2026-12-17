import { describe, expect, it } from 'vitest';
import {
  branchOptionsQuerySchema,
  clinicCreateOrderRequestSchema,
  clinicOrderListQuerySchema,
} from './portal.js';

const id = (n: number) => `0193b6a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PEDIDO = {
  clinicBranchId: id(2),
  patientId: id(3),
  requestingVetUserId: id(4),
  processingLabUnitId: id(5),
  examIds: [id(6)],
};

describe('clinicCreateOrderRequestSchema: pedido pelo portal', () => {
  it('aceita o pedido sem clínica, que sai da filial', () => {
    expect(clinicCreateOrderRequestSchema.parse(PEDIDO)).toEqual({
      ...PEDIDO,
      priority: 'ROTINA',
    });
  });

  it('recusa clínica no corpo', () => {
    expect(clinicCreateOrderRequestSchema.safeParse({ ...PEDIDO, clinicId: id(1) }).success).toBe(
      false,
    );
  });

  it('mantém as regras do pedido do lab (exame repetido)', () => {
    expect(
      clinicCreateOrderRequestSchema.safeParse({ ...PEDIDO, examIds: [id(6), id(6)] }).success,
    ).toBe(false);
  });
});

describe('clinicOrderListQuerySchema', () => {
  it('pagina e filtra por status, sem clínica nem unidade', () => {
    expect(clinicOrderListQuerySchema.parse({ status: 'SOLICITADO' })).toEqual({
      status: 'SOLICITADO',
      limit: 50,
    });
    expect(clinicOrderListQuerySchema.safeParse({ labUnitId: id(1) }).success).toBe(false);
  });
});

describe('branchOptionsQuerySchema', () => {
  it('exige a filial', () => {
    expect(branchOptionsQuerySchema.parse({ clinicBranchId: id(2) })).toEqual({
      clinicBranchId: id(2),
    });
    expect(branchOptionsQuerySchema.safeParse({}).success).toBe(false);
  });
});
