import type { Transaction } from '../../../core/db/unit-of-work.js';

export interface NewSupportGrant {
  readonly tenantId: string;
  readonly grantedBy: string;
  readonly platformAdminUserId: string;
  readonly reason: string;
  readonly hours: number;
}

/**
 * Concessões de suporte (`support_access_grants`, append-only). Período no relógio do banco.
 * Porta na aplicação porque a criação participa da transação do caso de uso (auditoria).
 */
export interface SupportGrantStore {
  isPlatformAdmin(tx: Transaction, userId: string): Promise<boolean>;
  create(tx: Transaction, grant: NewSupportGrant): Promise<string>;
  /** Concessão vigente agora do admin neste laboratório, se houver. */
  findActive(tenantId: string, platformAdminUserId: string): Promise<string | undefined>;
}

export const SUPPORT_GRANTS = Symbol('SupportGrantStore');
