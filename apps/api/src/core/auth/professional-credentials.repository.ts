import { Injectable } from '@nestjs/common';
import { TenantDatabase } from '../db/tenant-database.js';

/** Validade inclusiva até o fim do dia, no fuso do laboratório (PLANEJAMENTO §4.2). */
const CREDENCIAL_VIGENTE = `
  SELECT 1
    FROM professional_credentials pc
    JOIN tenants t ON t.id = pc.tenant_id
   WHERE pc.user_id = $1
     AND pc.status = 'VERIFICADA'
     AND (pc.valid_until IS NULL OR pc.valid_until >= (now() AT TIME ZONE t.timezone)::date)
   LIMIT 1`;

@Injectable()
export class ProfessionalCredentialsRepository {
  constructor(private readonly db: TenantDatabase) {}

  async hasActive(tenantId: string, userId: string): Promise<boolean> {
    const { rowCount } = await this.db.run(tenantId, (c) => c.query(CREDENCIAL_VIGENTE, [userId]));
    return rowCount === 1;
  }
}
