import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  OrderItemNotFoundError,
  ResultEntryInvalidError,
  ResultsIncompleteError,
  ResultsNotEditableError,
  ReviewerNotIndependentError,
  ReviewRequiredError,
} from './result-errors.js';

describe('erros de domínio da bancada', () => {
  it.each<[DomainError, string, string, string]>([
    [
      new OrderItemNotFoundError(),
      'ORDER_ITEM_NOT_FOUND',
      'NOT_FOUND',
      'Exame do pedido não encontrado.',
    ],
    [
      new ResultsNotEditableError(),
      'RESULTS_NOT_EDITABLE',
      'CONFLICT',
      'Os resultados só podem ser alterados com o exame em análise.',
    ],
    [
      new ResultEntryInvalidError('RESULT_VALUE_INVALID'),
      'RESULT_VALUE_INVALID',
      'INVALID',
      'Um dos valores não é válido para o analito.',
    ],
    [
      new ResultEntryInvalidError('RESULT_CALCULATED_READONLY'),
      'RESULT_CALCULATED_READONLY',
      'INVALID',
      'Analito calculado não é digitado: sai da fórmula.',
    ],
    [
      new ResultEntryInvalidError('RESULT_ANALYTE_UNKNOWN'),
      'RESULT_ANALYTE_UNKNOWN',
      'INVALID',
      'Um dos analitos não faz parte deste exame.',
    ],
    [
      new ResultsIncompleteError(),
      'RESULTS_INCOMPLETE',
      'INVALID',
      'Preencha todos os analitos obrigatórios antes de enviar.',
    ],
    [
      new ReviewRequiredError(),
      'REVIEW_REQUIRED',
      'INVALID',
      'O laboratório exige conferência por outra pessoa antes do envio.',
    ],
    [
      new ReviewerNotIndependentError(),
      'REVIEWER_NOT_INDEPENDENT',
      'INVALID',
      'Quem digitou os resultados não pode conferi-los.',
    ],
  ])('%s tem código, tipo e mensagem estáveis', (erro, code, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
