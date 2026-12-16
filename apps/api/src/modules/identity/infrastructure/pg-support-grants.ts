import { Inject, Injectable } from '@nestjs/common';
import { TenantDatabase } from '../../../core/db/tenant-database.js';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type { NewSupportGrant, SupportGrantStore } from '../application/support-grants.port.js';

@Injectable()
export class PgSupportGrants implements SupportGrantStore {
  constructor(
    private readonly db: TenantDatabase,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async isPlatformAdmin(tx: Transaction, userId: string): Promise<boolean> {
    const { rowCount } = await tx.query('SELECT 1 FROM platform_admins WHERE user_id = $1', [
      userId,
    ]);
    return rowCount === 1;
  }

  async create(tx: Transaction, g: NewSupportGrant): Promise<string> {
    const id = this.ids.next();
    await tx.query(
      `INSERT INTO support_access_grants
         (tenant_id, id, granted_by, platform_admin_user_id, reason, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(hours => $6))`,
      [g.tenantId, id, g.grantedBy, g.platformAdminUserId, g.reason, g.hours],
    );
    return id;
  }

  async findActive(tenantId: string, platformAdminUserId: string): Promise<string | undefined> {
    const { rows } = await this.db.run(tenantId, (c) =>
      c.query<{ id: string }>(
        `SELECT g.id
           FROM support_access_grants g
           JOIN platform_admins pa ON pa.user_id = g.platform_admin_user_id
           JOIN tenants t ON t.id = g.tenant_id
          WHERE g.platform_admin_user_id = $1
            AND g.starts_at <= now() AND g.expires_at > now() AND t.status = 'ATIVO'
          ORDER BY g.expires_at DESC
          LIMIT 1`,
        [platformAdminUserId],
      ),
    );
    return rows[0]?.id;
  }
}
