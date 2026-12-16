import { DomainError } from '../../../core/errors/domain-error.js';

/** E-mail inexistente, senha errada, usuário inativo ou sem senha: mesma resposta. */
export class InvalidCredentialsError extends DomainError {
  constructor() {
    super('INVALID_CREDENTIALS', 'UNAUTHENTICATED', 'E-mail ou senha incorretos.');
  }
}

export class InvalidMfaCodeError extends DomainError {
  constructor() {
    super('INVALID_MFA_CODE', 'UNAUTHENTICATED', 'Código do autenticador inválido.');
  }
}

export class InvalidLoginStepError extends DomainError {
  constructor() {
    super('INVALID_LOGIN_STEP', 'UNAUTHENTICATED', 'Etapa do login expirada. Entre novamente.');
  }
}

/** Rota que exige o access token atual (ex.: step-up) chamada sem um válido. */
export class SessionRequiredError extends DomainError {
  constructor() {
    super('UNAUTHENTICATED', 'UNAUTHENTICATED', 'Sessão inválida. Entre novamente.');
  }
}

/** Concessão de suporte só pode ir para um admin da plataforma (RN-IDN-06). */
export class NotAPlatformAdminError extends DomainError {
  constructor() {
    super('NOT_A_PLATFORM_ADMIN', 'INVALID', 'O usuário indicado não é do suporte da plataforma.');
  }
}

export class NoActiveMembershipError extends DomainError {
  constructor() {
    super('NO_ACTIVE_MEMBERSHIP', 'FORBIDDEN', 'Usuário sem vínculo ativo com laboratório.');
  }
}

export class MembershipUnavailableError extends DomainError {
  constructor() {
    super('MEMBERSHIP_UNAVAILABLE', 'FORBIDDEN', 'Sem vínculo ativo com este laboratório.');
  }
}

export class InvalidRefreshError extends DomainError {
  constructor() {
    super('INVALID_REFRESH', 'UNAUTHENTICATED', 'Sessão expirada. Entre novamente.');
  }
}

/** Refresh já trocado apresentado de novo: sinal de roubo — a família inteira é revogada. */
export class RefreshReusedError extends DomainError {
  constructor() {
    super('REFRESH_REUSED', 'UNAUTHENTICATED', 'Sessão encerrada por segurança. Entre novamente.');
  }
}
