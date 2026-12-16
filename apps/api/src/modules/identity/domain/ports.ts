import type { ActiveMembership } from './login-step.js';

export interface UserAccount {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly active: boolean;
  /** `null` enquanto o convite não foi aceito (senha não definida). */
  readonly passwordHash: string | null;
  readonly mfaEnabled: boolean;
  readonly mfaSecretEnc: Buffer | null;
}

export interface UserAccountRepository {
  findByEmail(email: string): Promise<UserAccount | undefined>;
  findById(id: string): Promise<UserAccount | undefined>;
}

export interface UserMembershipDirectory {
  /** Vínculos ATIVOS de tenants ATIVOS do usuário, em todos os tenants. */
  listActive(userId: string): Promise<ActiveMembership[]>;
}

export interface NewSession {
  readonly userId: string;
  readonly tenantId: string;
  readonly tokenHash: string;
  readonly ip: string | undefined;
  readonly userAgent: string | undefined;
}

export type RotateResult =
  | { readonly status: 'OK'; readonly userId: string; readonly tenantId: string }
  | { readonly status: 'REUSED' }
  | { readonly status: 'INVALID' };

/** Sessões de refresh (`user_sessions`). Validade e horários vêm do banco. */
export interface SessionStore {
  /** Cria uma família nova de sessões. */
  create(session: NewSession): Promise<void>;
  /**
   * Troca atomicamente o refresh `tokenHash` por `newTokenHash` na mesma família. Refresh
   * já trocado → revoga a família inteira e devolve REUSED (RN-IDN-03).
   * Com `tenantId`, a nova sessão passa para esse tenant (troca de laboratório); o prazo é herdado.
   */
  rotate(tokenHash: string, newTokenHash: string, tenantId?: string): Promise<RotateResult>;
  /** Dono da sessão do refresh, mesmo já trocado ou expirado (quem `rotate` vai validar). */
  ownerOf(tokenHash: string): Promise<string | undefined>;
  /** Revoga a família da sessão (logout ou vínculo que deixou de valer). */
  revokeFamily(tokenHash: string): Promise<void>;
}

export const USER_ACCOUNTS = Symbol('UserAccountRepository');
export const USER_MEMBERSHIPS = Symbol('UserMembershipDirectory');
export const SESSION_STORE = Symbol('SessionStore');
