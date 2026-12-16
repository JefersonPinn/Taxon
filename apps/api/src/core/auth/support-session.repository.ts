import { Injectable } from '@nestjs/common';
import { SUPPORT_PERMISSIONS, type ProfileId } from '@taxon/shared';
import { TenantDatabase } from '../db/tenant-database.js';
import type { SupportAccess } from './access-token.service.js';
import type { SessionSnapshot } from './session-grants.repository.js';

const CONCESSAO_VIGENTE = `
  SELECT u.mfa_enabled
    FROM support_access_grants g
    JOIN users u ON u.id = g.platform_admin_user_id
    JOIN platform_admins pa ON pa.user_id = u.id
    JOIN tenants t ON t.id = g.tenant_id
   WHERE g.id = $1 AND g.platform_admin_user_id = $2
     AND g.starts_at <= now() AND g.expires_at > now()
     AND u.status = 'ATIVO' AND t.status = 'ATIVO'`;

/**
 * Sessão do suporte da plataforma: vale enquanto a concessão estiver vigente, conferida a
 * cada request no relógio do banco (RN-IDN-06). Permissões: só leituras (SUPPORT_PERMISSIONS).
 */
@Injectable()
export class SupportSessionRepository {
  constructor(private readonly db: TenantDatabase) {}

  async load(subject: SupportAccess): Promise<SessionSnapshot | null> {
    const { rows } = await this.db.run(subject.tenantId, (c) =>
      c.query<{ mfa_enabled: boolean }>(CONCESSAO_VIGENTE, [
        subject.supportGrantId,
        subject.userId,
      ]),
    );
    const sessao = rows[0];
    if (sessao === undefined) {
      return null;
    }
    return {
      // A concessão faz o papel de perfil para o authorize(); a auditoria a registra
      // como escopo SUPPORT_GRANT, não como perfil (AuditService).
      grants: [
        {
          profileId: subject.supportGrantId as ProfileId,
          profileName: 'Concessão de suporte',
          permissions: SUPPORT_PERMISSIONS,
          scope: { type: 'TENANT' },
        },
      ],
      mfaEnabled: sessao.mfa_enabled,
    };
  }
}
