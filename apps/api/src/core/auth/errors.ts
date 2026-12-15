import { DomainError } from '../errors/domain-error.js';

/** A permissão da rota exige MFA e o usuário não o configurou (RN-IDN-04). */
export class MfaRequiredError extends DomainError {
  constructor() {
    super('MFA_REQUIRED', 'FORBIDDEN', 'Esta ação exige autenticação em dois fatores.');
  }
}
