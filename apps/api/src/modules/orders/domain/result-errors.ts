import type { EntryProblem } from '@taxon/shared';
import { DomainError } from '../../../core/errors/domain-error.js';

export class OrderItemNotFoundError extends DomainError {
  constructor() {
    super('ORDER_ITEM_NOT_FOUND', 'NOT_FOUND', 'Exame do pedido não encontrado.');
  }
}

/** Digitação e conferência só com o exame em análise; depois da submissão, só devolvendo. */
export class ResultsNotEditableError extends DomainError {
  constructor() {
    super(
      'RESULTS_NOT_EDITABLE',
      'CONFLICT',
      'Os resultados só podem ser alterados com o exame em análise.',
    );
  }
}

const MENSAGENS: Record<EntryProblem['code'], string> = {
  RESULT_VALUE_INVALID: 'Um dos valores não é válido para o analito.',
  RESULT_CALCULATED_READONLY: 'Analito calculado não é digitado: sai da fórmula.',
  RESULT_ANALYTE_UNKNOWN: 'Um dos analitos não faz parte deste exame.',
};

export class ResultEntryInvalidError extends DomainError {
  constructor(code: EntryProblem['code']) {
    super(code, 'INVALID', MENSAGENS[code]);
  }
}

/** Analito obrigatório vazio ou calculado sem resolver (RN-ITEM-03). */
export class ResultsIncompleteError extends DomainError {
  constructor() {
    super(
      'RESULTS_INCOMPLETE',
      'INVALID',
      'Preencha todos os analitos obrigatórios antes de enviar.',
    );
  }
}

/** Com conferência independente exigida, a submissão espera a conferência (RN-ITEM-04). */
export class ReviewRequiredError extends DomainError {
  constructor() {
    super(
      'REVIEW_REQUIRED',
      'INVALID',
      'O laboratório exige conferência por outra pessoa antes do envio.',
    );
  }
}

export class ReviewerNotIndependentError extends DomainError {
  constructor() {
    super(
      'REVIEWER_NOT_INDEPENDENT',
      'INVALID',
      'Quem digitou os resultados não pode conferi-los.',
    );
  }
}
