import { DomainError } from '../errors/domain-error.js';

/** A permissão da rota exige MFA e o usuário não o configurou (RN-IDN-04). */
export class MfaRequiredError extends DomainError {
  constructor() {
    super('MFA_REQUIRED', 'FORBIDDEN', 'Esta ação exige autenticação em dois fatores.');
  }
}

/** Falta reautenticação recente, ou ela passou de 5 minutos (RN-IDN-05). */
export class StepUpRequiredError extends DomainError {
  constructor() {
    super('STEP_UP_REQUIRED', 'FORBIDDEN', 'Confirme o código do autenticador para continuar.');
  }
}
