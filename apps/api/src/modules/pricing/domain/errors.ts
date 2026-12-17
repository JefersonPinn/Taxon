import { DomainError } from '../../../core/errors/domain-error.js';

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class PriceTableNotFoundError extends DomainError {
  constructor() {
    super('PRICE_TABLE_NOT_FOUND', 'NOT_FOUND', 'Tabela de preço não encontrada.');
  }
}

/** Inexistente ou de outra tabela que não a da rota. */
export class PriceItemNotFoundError extends DomainError {
  constructor() {
    super('PRICE_ITEM_NOT_FOUND', 'NOT_FOUND', 'Preço não encontrado.');
  }
}

/** Exame informado no corpo não existe no tenant. */
export class PriceExamNotFoundError extends DomainError {
  constructor() {
    super('PRICE_EXAM_NOT_FOUND', 'INVALID', 'O exame informado não existe.');
  }
}

export class PriceItemClosedError extends DomainError {
  constructor() {
    super('PRICE_ITEM_CLOSED', 'CONFLICT', 'Esse preço já não está vigente.');
  }
}
