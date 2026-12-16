import { Injectable } from '@nestjs/common';
import { TenantDatabase } from '../../../core/db/tenant-database.js';
import type { ActiveMembership } from '../domain/login-step.js';
import type { UserMembershipDirectory } from '../domain/ports.js';

interface Linha {
  tenant_id: string;
  membership_id: string;
  member_type: string;
  tenant_name: string;
}

/** Usa a função `auth_user_memberships` (migration 0004): o RLS esconde vínculos sem tenant. */
@Injectable()
export class PgUserMemberships implements UserMembershipDirectory {
  constructor(private readonly db: TenantDatabase) {}

  async listActive(userId: string): Promise<ActiveMembership[]> {
    const { rows } = await this.db.runWithoutTenant((c) =>
      c.query<Linha>('SELECT * FROM auth_user_memberships($1) ORDER BY tenant_name, tenant_id', [
        userId,
      ]),
    );
    return rows.map((l) => ({
      tenantId: l.tenant_id,
      membershipId: l.membership_id,
      memberType: l.member_type,
      tenantName: l.tenant_name,
    }));
  }
}
