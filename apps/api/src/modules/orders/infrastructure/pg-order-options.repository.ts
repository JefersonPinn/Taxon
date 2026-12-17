import { Injectable } from '@nestjs/common';
import type { BranchOption, NamedOption, PricedExamOption, VetOption } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import type { OrderOptionsRepository } from '../domain/option-ports.js';
import { VIGENTE } from './pg-order.repository.js';

@Injectable()
export class PgOrderOptionsRepository implements OrderOptionsRepository {
  async labUnits(tx: Transaction): Promise<readonly NamedOption[]> {
    const { rows } = await tx.query<NamedOption>(
      'SELECT id, name FROM lab_units WHERE is_active ORDER BY name, id',
    );
    return rows;
  }

  async clinics(tx: Transaction): Promise<readonly NamedOption[]> {
    const { rows } = await tx.query<NamedOption>(
      'SELECT id, trade_name AS name FROM clinics WHERE is_active ORDER BY trade_name, id',
    );
    return rows;
  }

  async branches(
    tx: Transaction,
    clinicIds: readonly string[],
    branchIds: readonly string[],
  ): Promise<readonly BranchOption[]> {
    const { rows } = await tx.query<BranchOption>(
      `SELECT id, clinic_id AS "clinicId", name FROM clinic_branches
        WHERE is_active AND (clinic_id = ANY($1::uuid[]) OR id = ANY($2::uuid[]))
        ORDER BY name, id`,
      [clinicIds, branchIds],
    );
    return rows;
  }

  async vets(tx: Transaction, branchId: string): Promise<readonly VetOption[]> {
    const { rows } = await tx.query<VetOption>(
      `SELECT DISTINCT u.id AS "userId", u.name
         FROM clinic_branches b
         JOIN memberships m ON m.member_type = 'CLINIC' AND m.status = 'ATIVO'
         JOIN users u ON u.id = m.user_id
        WHERE b.id = $1
          AND EXISTS (
            SELECT 1 FROM membership_profiles mp
             WHERE mp.membership_id = m.id
               AND ((mp.scope_type = 'CLINIC' AND mp.clinic_id = b.clinic_id)
                 OR (mp.scope_type = 'CLINIC_BRANCH' AND mp.clinic_branch_id = b.id)))
          AND EXISTS (
            SELECT 1 FROM professional_credentials pc JOIN tenants t ON t.id = pc.tenant_id
             WHERE pc.user_id = m.user_id AND pc.status IN ('PENDENTE', 'VERIFICADA')
               AND (pc.valid_until IS NULL
                 OR pc.valid_until >= (now() AT TIME ZONE t.timezone)::date))
        ORDER BY u.name, u.id`,
      [branchId],
    );
    return rows;
  }

  async pricedExams(tx: Transaction, clinicId: string): Promise<readonly PricedExamOption[]> {
    const { rows } = await tx.query<PricedExamOption>(
      `SELECT e.id, e.code, e.name, coalesce(pc.price, pd.price)::text AS price
         FROM exams e
         LEFT JOIN clinics c ON c.id = $1
         LEFT JOIN price_table_items pc
           ON pc.price_table_id = c.price_table_id AND pc.exam_id = e.id AND ${VIGENTE('pc')}
         LEFT JOIN price_tables dt ON dt.is_default
         LEFT JOIN price_table_items pd
           ON pd.price_table_id = dt.id AND pd.exam_id = e.id AND ${VIGENTE('pd')}
        WHERE e.is_active AND coalesce(pc.price, pd.price) IS NOT NULL
        ORDER BY e.name, e.id`,
      [clinicId],
    );
    return rows;
  }
}
