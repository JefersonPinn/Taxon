import { DomainError } from '../errors/domain-error.js';

/** A permissão da rota exige MFA e o usuário não o configurou (RN-IDN-04). */
export class MfaRequiredError extends DomainError {
  constructor() {
    super('MFA_REQUIRED', 'FORBIDDEN', 'Esta ação exige autenticação em dois fatores.');
  }
}

/** Assinar ou retificar exige credencial profissional ativa e verificada (RN-PRM-07). */
export class CredentialRequiredError extends DomainError {
  constructor() {
    super(
      'CREDENTIAL_REQUIRED',
      'FORBIDDEN',
      'É preciso ter credencial profissional verificada e vigente.',
    );
  }
}

/**
 * Suporte sem concessão vigente neste laboratório — ou usuário que nem é suporte: mesma
 * resposta, para não revelar quem é admin da plataforma (RN-IDN-06).
 */
export class SupportGrantRequiredError extends DomainError {
  constructor() {
    super('SUPPORT_GRANT_REQUIRED', 'FORBIDDEN', 'Sem concessão de suporte vigente.');
  }
}

/** Falta reautenticação recente, ou ela passou de 5 minutos (RN-IDN-05). */
export class StepUpRequiredError extends DomainError {
  constructor() {
    super('STEP_UP_REQUIRED', 'FORBIDDEN', 'Confirme o código do autenticador para continuar.');
  }
}
