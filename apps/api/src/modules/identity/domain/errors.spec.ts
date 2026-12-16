import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  InvalidCredentialsError,
  InvalidLoginStepError,
  InvalidMfaCodeError,
  InvalidRefreshError,
  MembershipUnavailableError,
  NoActiveMembershipError,
  NotAPlatformAdminError,
  RefreshReusedError,
  SessionRequiredError,
} from './errors.js';

// code e kind são contrato da API (problem+json e status HTTP); a mensagem é o texto ao usuário.
const casos: readonly (readonly [string, DomainError, string, string])[] = [
  [
    'INVALID_CREDENTIALS',
    new InvalidCredentialsError(),
    'UNAUTHENTICATED',
    'E-mail ou senha incorretos.',
  ],
  [
    'INVALID_MFA_CODE',
    new InvalidMfaCodeError(),
    'UNAUTHENTICATED',
    'Código do autenticador inválido.',
  ],
  [
    'INVALID_LOGIN_STEP',
    new InvalidLoginStepError(),
    'UNAUTHENTICATED',
    'Etapa do login expirada. Entre novamente.',
  ],
  [
    'UNAUTHENTICATED',
    new SessionRequiredError(),
    'UNAUTHENTICATED',
    'Sessão inválida. Entre novamente.',
  ],
  [
    'NOT_A_PLATFORM_ADMIN',
    new NotAPlatformAdminError(),
    'INVALID',
    'O usuário indicado não é do suporte da plataforma.',
  ],
  [
    'NO_ACTIVE_MEMBERSHIP',
    new NoActiveMembershipError(),
    'FORBIDDEN',
    'Usuário sem vínculo ativo com laboratório.',
  ],
  [
    'MEMBERSHIP_UNAVAILABLE',
    new MembershipUnavailableError(),
    'FORBIDDEN',
    'Sem vínculo ativo com este laboratório.',
  ],
  [
    'INVALID_REFRESH',
    new InvalidRefreshError(),
    'UNAUTHENTICATED',
    'Sessão expirada. Entre novamente.',
  ],
  [
    'REFRESH_REUSED',
    new RefreshReusedError(),
    'UNAUTHENTICATED',
    'Sessão encerrada por segurança. Entre novamente.',
  ],
];

describe('erros de domínio da identidade', () => {
  it.each(casos)('%s: expõe código, tipo e mensagem estáveis', (code, erro, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
