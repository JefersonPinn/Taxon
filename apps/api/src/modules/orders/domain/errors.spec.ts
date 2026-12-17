import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  OrderBranchInvalidError,
  OrderExamInvalidError,
  OrderLabUnitInvalidError,
  OrderNotFoundError,
  OrderPatientInvalidError,
  PriceNotFoundError,
  RequestingVetInvalidError,
  RequisitionNotAvailableError,
} from './errors.js';

describe('erros de domínio de pedidos', () => {
  it.each<[DomainError, string, string, string]>([
    [new OrderNotFoundError(), 'ORDER_NOT_FOUND', 'NOT_FOUND', 'Pedido não encontrado.'],
    [
      new PriceNotFoundError(),
      'PRICE_NOT_FOUND',
      'INVALID',
      'Um dos exames não tem preço na tabela da clínica nem na tabela padrão.',
    ],
    [
      new RequestingVetInvalidError(),
      'REQUESTING_VET_INVALID',
      'INVALID',
      'O veterinário solicitante precisa ser da filial do pedido e ter credencial ativa.',
    ],
    [
      new OrderPatientInvalidError(),
      'ORDER_PATIENT_INVALID',
      'INVALID',
      'O paciente informado não é desta clínica.',
    ],
    [
      new OrderBranchInvalidError(),
      'ORDER_BRANCH_INVALID',
      'INVALID',
      'A filial informada não é desta clínica.',
    ],
    [
      new OrderExamInvalidError(),
      'ORDER_EXAM_INVALID',
      'INVALID',
      'Um dos exames não existe ou está inativo.',
    ],
    [
      new OrderLabUnitInvalidError(),
      'ORDER_LAB_UNIT_INVALID',
      'INVALID',
      'A unidade de processamento não existe ou está inativa.',
    ],
    [
      new RequisitionNotAvailableError(),
      'REQUISITION_NOT_AVAILABLE',
      'CONFLICT',
      'A guia de requisição só existe para pedido validado e não cancelado.',
    ],
  ])('%s tem código, tipo e mensagem estáveis', (erro, code, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
