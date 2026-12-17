import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  ClinicBranchNotFoundError,
  ClinicNotFoundError,
  ClinicPriceTableNotFoundError,
  LabUnitCodeTakenError,
  LabUnitNotFoundError,
} from './errors.js';

describe('erros de domínio da organização', () => {
  it.each<[DomainError, string, string, string]>([
    [
      new LabUnitCodeTakenError(),
      'LAB_UNIT_CODE_TAKEN',
      'CONFLICT',
      'Já existe uma unidade com esse código.',
    ],
    [new LabUnitNotFoundError(), 'LAB_UNIT_NOT_FOUND', 'NOT_FOUND', 'Unidade não encontrada.'],
    [new ClinicNotFoundError(), 'CLINIC_NOT_FOUND', 'NOT_FOUND', 'Clínica não encontrada.'],
    [
      new ClinicBranchNotFoundError(),
      'CLINIC_BRANCH_NOT_FOUND',
      'NOT_FOUND',
      'Filial não encontrada.',
    ],
    [
      new ClinicPriceTableNotFoundError(),
      'CLINIC_PRICE_TABLE_NOT_FOUND',
      'INVALID',
      'A tabela de preço informada não existe.',
    ],
  ])('%s tem código, tipo e mensagem estáveis', (erro, code, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
