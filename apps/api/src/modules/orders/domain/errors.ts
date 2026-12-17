import { DomainError } from '../../../core/errors/domain-error.js';

export class OrderNotFoundError extends DomainError {
  constructor() {
    super('ORDER_NOT_FOUND', 'NOT_FOUND', 'Pedido não encontrado.');
  }
}

/** Exame sem preço vigente na tabela da clínica nem na padrão (RN-ORD-02). */
export class PriceNotFoundError extends DomainError {
  constructor() {
    super(
      'PRICE_NOT_FOUND',
      'INVALID',
      'Um dos exames não tem preço na tabela da clínica nem na tabela padrão.',
    );
  }
}

/** Vet sem acesso à filial do pedido ou sem credencial ativa (RN-ORD-03). */
export class RequestingVetInvalidError extends DomainError {
  constructor() {
    super(
      'REQUESTING_VET_INVALID',
      'INVALID',
      'O veterinário solicitante precisa ser da filial do pedido e ter credencial ativa.',
    );
  }
}

export class OrderPatientInvalidError extends DomainError {
  constructor() {
    super('ORDER_PATIENT_INVALID', 'INVALID', 'O paciente informado não é desta clínica.');
  }
}

export class OrderBranchInvalidError extends DomainError {
  constructor() {
    super('ORDER_BRANCH_INVALID', 'INVALID', 'A filial informada não é desta clínica.');
  }
}

export class OrderExamInvalidError extends DomainError {
  constructor() {
    super('ORDER_EXAM_INVALID', 'INVALID', 'Um dos exames não existe ou está inativo.');
  }
}

export class OrderLabUnitInvalidError extends DomainError {
  constructor() {
    super(
      'ORDER_LAB_UNIT_INVALID',
      'INVALID',
      'A unidade de processamento não existe ou está inativa.',
    );
  }
}

/** A guia só existe depois da validação e não é emitida para pedido cancelado (D5). */
export class RequisitionNotAvailableError extends DomainError {
  constructor() {
    super(
      'REQUISITION_NOT_AVAILABLE',
      'CONFLICT',
      'A guia de requisição só existe para pedido validado e não cancelado.',
    );
  }
}

export class SampleNotFoundError extends DomainError {
  constructor() {
    super('SAMPLE_NOT_FOUND', 'NOT_FOUND', 'Amostra não encontrada.');
  }
}

/** O exame do tubo precisa ser deste pedido e estar aguardando amostra ou em análise. */
export class SampleItemInvalidError extends DomainError {
  constructor() {
    super(
      'SAMPLE_ITEM_INVALID',
      'INVALID',
      'Um dos exames não é deste pedido ou não aceita amostra agora.',
    );
  }
}

export class SampleTypeMismatchError extends DomainError {
  constructor() {
    super(
      'SAMPLE_TYPE_MISMATCH',
      'INVALID',
      'O tipo de amostra do tubo não é o dos exames informados.',
    );
  }
}

/** A coleta é declarada pela clínica e não pode estar depois do recebimento (RN-SMP-07). */
export class CollectedAtFutureError extends DomainError {
  constructor() {
    super('COLLECTED_AT_FUTURE', 'INVALID', 'A data da coleta não pode estar no futuro.');
  }
}

export class SampleTransferSameUnitError extends DomainError {
  constructor() {
    super('SAMPLE_TRANSFER_SAME_UNIT', 'INVALID', 'A amostra já está nesta unidade.');
  }
}
