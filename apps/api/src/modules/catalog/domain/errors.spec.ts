import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import { SampleTypeNotFoundError, SpeciesNameTakenError, SpeciesNotFoundError } from './errors.js';

// code e kind são contrato da API (problem+json e status HTTP); a mensagem é o texto ao usuário.
const casos: readonly (readonly [string, DomainError, string, string])[] = [
  [
    'SPECIES_NAME_TAKEN',
    new SpeciesNameTakenError(),
    'CONFLICT',
    'Já existe uma espécie com esse nome.',
  ],
  ['SPECIES_NOT_FOUND', new SpeciesNotFoundError(), 'NOT_FOUND', 'Espécie não encontrada.'],
  [
    'SAMPLE_TYPE_NOT_FOUND',
    new SampleTypeNotFoundError(),
    'NOT_FOUND',
    'Tipo de amostra não encontrado.',
  ],
];

describe('erros de domínio do catálogo', () => {
  it.each(casos)('%s: expõe código, tipo e mensagem estáveis', (code, erro, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
