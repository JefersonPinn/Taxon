import { DomainError } from '../../../core/errors/domain-error.js';

/** O lab precisa indicar a clínica (RN-PAT-02); o portal da clínica a deduz do escopo. */
export class ClinicRequiredError extends DomainError {
  constructor() {
    super('CLINIC_REQUIRED', 'INVALID', 'Informe a clínica.');
  }
}

export class TutorNotFoundError extends DomainError {
  constructor() {
    super('TUTOR_NOT_FOUND', 'NOT_FOUND', 'Tutor não encontrado.');
  }
}

export class TutorClinicNotFoundError extends DomainError {
  constructor() {
    super('TUTOR_CLINIC_NOT_FOUND', 'INVALID', 'A clínica informada não existe.');
  }
}

export class PatientNotFoundError extends DomainError {
  constructor() {
    super('PATIENT_NOT_FOUND', 'NOT_FOUND', 'Paciente não encontrado.');
  }
}

export class PatientClinicNotFoundError extends DomainError {
  constructor() {
    super('PATIENT_CLINIC_NOT_FOUND', 'INVALID', 'A clínica informada não existe.');
  }
}

/** Tutor inexistente ou de outra clínica que não a do paciente. */
export class PatientTutorNotFoundError extends DomainError {
  constructor() {
    super('PATIENT_TUTOR_NOT_FOUND', 'INVALID', 'O tutor informado não existe nesta clínica.');
  }
}

export class PatientSpeciesNotFoundError extends DomainError {
  constructor() {
    super('PATIENT_SPECIES_NOT_FOUND', 'INVALID', 'A espécie informada não existe.');
  }
}

export class PatientBirthDateFutureError extends DomainError {
  constructor() {
    super('PATIENT_BIRTH_DATE_FUTURE', 'INVALID', 'A data de nascimento não pode estar no futuro.');
  }
}
