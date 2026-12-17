import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  ClinicRequiredError,
  PatientBirthDateFutureError,
  PatientClinicNotFoundError,
  PatientNotFoundError,
  PatientSpeciesNotFoundError,
  PatientTutorNotFoundError,
  TutorClinicNotFoundError,
  TutorNotFoundError,
} from './errors.js';

describe('erros de domínio de tutores e pacientes', () => {
  it.each<[DomainError, string, string, string]>([
    [new ClinicRequiredError(), 'CLINIC_REQUIRED', 'INVALID', 'Informe a clínica.'],
    [new TutorNotFoundError(), 'TUTOR_NOT_FOUND', 'NOT_FOUND', 'Tutor não encontrado.'],
    [
      new TutorClinicNotFoundError(),
      'TUTOR_CLINIC_NOT_FOUND',
      'INVALID',
      'A clínica informada não existe.',
    ],
    [new PatientNotFoundError(), 'PATIENT_NOT_FOUND', 'NOT_FOUND', 'Paciente não encontrado.'],
    [
      new PatientClinicNotFoundError(),
      'PATIENT_CLINIC_NOT_FOUND',
      'INVALID',
      'A clínica informada não existe.',
    ],
    [
      new PatientTutorNotFoundError(),
      'PATIENT_TUTOR_NOT_FOUND',
      'INVALID',
      'O tutor informado não existe nesta clínica.',
    ],
    [
      new PatientSpeciesNotFoundError(),
      'PATIENT_SPECIES_NOT_FOUND',
      'INVALID',
      'A espécie informada não existe.',
    ],
    [
      new PatientBirthDateFutureError(),
      'PATIENT_BIRTH_DATE_FUTURE',
      'INVALID',
      'A data de nascimento não pode estar no futuro.',
    ],
  ])('%s tem código, tipo e mensagem estáveis', (erro, code, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
