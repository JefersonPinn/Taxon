import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  PriceExamNotFoundError,
  PriceItemClosedError,
  PriceItemNotFoundError,
  PriceTableNotFoundError,
} from './errors.js';

// code e kind são contrato da API (problem+json e status HTTP); a mensagem é o texto ao usuário.
describe('erros de domínio de preços', () => {
  it.each<[DomainError, string, string, string]>([
    [
      new PriceTableNotFoundError(),
      'PRICE_TABLE_NOT_FOUND',
      'NOT_FOUND',
      'Tabela de preço não encontrada.',
    ],
    [new PriceItemNotFoundError(), 'PRICE_ITEM_NOT_FOUND', 'NOT_FOUND', 'Preço não encontrado.'],
    [
      new PriceExamNotFoundError(),
      'PRICE_EXAM_NOT_FOUND',
      'INVALID',
      'O exame informado não existe.',
    ],
    [
      new PriceItemClosedError(),
      'PRICE_ITEM_CLOSED',
      'CONFLICT',
      'Esse preço já não está vigente.',
    ],
  ])('%s tem código, tipo e mensagem estáveis', (erro, code, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
