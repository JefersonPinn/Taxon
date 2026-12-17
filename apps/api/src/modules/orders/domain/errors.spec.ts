import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  CollectedAtFutureError,
  OrderBranchInvalidError,
  OrderExamInvalidError,
  OrderLabUnitInvalidError,
  OrderNotFoundError,
  OrderPatientInvalidError,
  PriceNotFoundError,
  RequestingVetInvalidError,
  RequisitionNotAvailableError,
  SampleItemInvalidError,
  SampleNotFoundError,
  SampleTransferSameUnitError,
  SampleTypeMismatchError,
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
    [new SampleNotFoundError(), 'SAMPLE_NOT_FOUND', 'NOT_FOUND', 'Amostra não encontrada.'],
    [
      new SampleItemInvalidError(),
      'SAMPLE_ITEM_INVALID',
      'INVALID',
      'Um dos exames não é deste pedido ou não aceita amostra agora.',
    ],
    [
      new SampleTypeMismatchError(),
      'SAMPLE_TYPE_MISMATCH',
      'INVALID',
      'O tipo de amostra do tubo não é o dos exames informados.',
    ],
    [
      new CollectedAtFutureError(),
      'COLLECTED_AT_FUTURE',
      'INVALID',
      'A data da coleta não pode estar no futuro.',
    ],
    [
      new SampleTransferSameUnitError(),
      'SAMPLE_TRANSFER_SAME_UNIT',
      'INVALID',
      'A amostra já está nesta unidade.',
    ],
  ])('%s tem código, tipo e mensagem estáveis', (erro, code, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
