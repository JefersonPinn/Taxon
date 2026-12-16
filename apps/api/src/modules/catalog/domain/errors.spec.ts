import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  AnalyteCodeTakenError,
  AnalyteFieldNotApplicableError,
  AnalyteNotFoundError,
  ExamAnalyteUnknownError,
  ExamCodeTakenError,
  ExamNotFoundError,
  ExamSampleTypeUnknownError,
  FormulaCycleError,
  FormulaSyntaxError,
  FormulaUnknownRefError,
  RangeAnalyteNotNumericError,
  RangeAnalyteUnknownError,
  RangeOverlapError,
  RangeSpeciesUnknownError,
  SampleTypeNotFoundError,
  SpeciesNameTakenError,
  SpeciesNotFoundError,
} from './errors.js';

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
  [
    'ANALYTE_CODE_TAKEN',
    new AnalyteCodeTakenError(),
    'CONFLICT',
    'Já existe um analito com esse código.',
  ],
  ['ANALYTE_NOT_FOUND', new AnalyteNotFoundError(), 'NOT_FOUND', 'Analito não encontrado.'],
  [
    'ANALYTE_FIELD_NOT_APPLICABLE',
    new AnalyteFieldNotApplicableError(),
    'INVALID',
    'Esse campo não se aplica ao tipo de resultado do analito.',
  ],
  ['EXAM_CODE_TAKEN', new ExamCodeTakenError(), 'CONFLICT', 'Já existe um exame com esse código.'],
  ['EXAM_NOT_FOUND', new ExamNotFoundError(), 'NOT_FOUND', 'Exame não encontrado.'],
  [
    'EXAM_ANALYTE_UNKNOWN',
    new ExamAnalyteUnknownError(),
    'INVALID',
    'Um dos analitos do exame não existe no laboratório.',
  ],
  [
    'EXAM_SAMPLE_TYPE_UNKNOWN',
    new ExamSampleTypeUnknownError(),
    'INVALID',
    'O tipo de amostra do exame não existe no laboratório.',
  ],
  [
    'RANGE_ANALYTE_UNKNOWN',
    new RangeAnalyteUnknownError(),
    'INVALID',
    'O analito da faixa não existe no laboratório.',
  ],
  [
    'RANGE_SPECIES_UNKNOWN',
    new RangeSpeciesUnknownError(),
    'INVALID',
    'A espécie da faixa não existe no laboratório.',
  ],
  [
    'RANGE_ANALYTE_NOT_NUMERIC',
    new RangeAnalyteNotNumericError(),
    'INVALID',
    'Faixa de referência só se aplica a analito numérico ou calculado.',
  ],
  [
    'RANGE_OVERLAP',
    new RangeOverlapError(),
    'CONFLICT',
    'Outra faixa foi cadastrada ao mesmo tempo para este analito; tente de novo.',
  ],
  [
    'FORMULA_UNKNOWN_REF',
    new FormulaUnknownRefError('VCM', 'HT'),
    'INVALID',
    'A fórmula de VCM usa HT, que não está no exame.',
  ],
  [
    'FORMULA_CYCLE',
    new FormulaCycleError(['A', 'B', 'A']),
    'INVALID',
    'As fórmulas formam um ciclo: A → B → A.',
  ],
  [
    'FORMULA_SYNTAX',
    new FormulaSyntaxError(3),
    'INVALID',
    'A fórmula tem um erro de sintaxe na posição 3.',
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
