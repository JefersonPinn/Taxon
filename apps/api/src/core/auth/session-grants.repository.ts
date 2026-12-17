import { Injectable } from '@nestjs/common';
import {
  PERMISSION_CODES,
  type ClinicBranchId,
  type ClinicId,
  type LabUnitId,
  type PermissionCode,
  type ProfileGrant,
  type ProfileId,
  type ScopeGrant,
} from '@taxon/shared';
import type pg from 'pg';
import { z } from 'zod';
import { TenantDatabase } from '../db/tenant-database.js';
import type { MemberAccess } from './access-token.service.js';

const SESSAO_ATIVA = `
  SELECT u.mfa_enabled
    FROM memberships m
    JOIN users u ON u.id = m.user_id
    JOIN tenants t ON t.id = m.tenant_id
   WHERE m.id = $1 AND m.user_id = $2
     AND m.status = 'ATIVO' AND u.status = 'ATIVO' AND t.status = 'ATIVO'`;

const PERFIS = `
  SELECT mp.profile_id, ap.name, mp.scope_type, mp.lab_unit_id, mp.clinic_id, mp.clinic_branch_id,
         coalesce(array_agg(pp.permission_code ORDER BY pp.permission_code)
                    FILTER (WHERE pp.permission_code IS NOT NULL), '{}') AS permissions
    FROM membership_profiles mp
    JOIN access_profiles ap ON ap.tenant_id = mp.tenant_id AND ap.id = mp.profile_id
    LEFT JOIN access_profile_permissions pp
           ON pp.tenant_id = mp.tenant_id AND pp.profile_id = mp.profile_id
   WHERE mp.membership_id = $1 AND ap.is_active
   GROUP BY mp.id, mp.profile_id, ap.name, mp.scope_type, mp.lab_unit_id, mp.clinic_id,
            mp.clinic_branch_id
   ORDER BY mp.id`;

const codigo = z.enum(PERMISSION_CODES as [PermissionCode, ...PermissionCode[]]);

const linhaSchema = z
  .object({
    profile_id: z.string(),
    name: z.string(),
    permissions: z.array(codigo),
    scope_type: z.enum(['TENANT', 'LAB_UNIT', 'CLINIC', 'CLINIC_BRANCH']),
    lab_unit_id: z.string().nullable(),
    clinic_id: z.string().nullable(),
    clinic_branch_id: z.string().nullable(),
  })
  .transform((l): ProfileGrant => ({
    profileId: l.profile_id as ProfileId,
    profileName: l.name,
    permissions: l.permissions,
    scope: escopo(l),
  }));

function escopo(l: {
  scope_type: ScopeGrant['type'];
  lab_unit_id: string | null;
  clinic_id: string | null;
  clinic_branch_id: string | null;
}): ScopeGrant {
  // As colunas de escopo são garantidas por CHECK no banco (membership_profiles_scope_ck).
  switch (l.scope_type) {
    case 'TENANT':
      return { type: 'TENANT' };
    case 'LAB_UNIT':
      return { type: 'LAB_UNIT', labUnitId: l.lab_unit_id as LabUnitId };
    case 'CLINIC':
      return { type: 'CLINIC', clinicId: l.clinic_id as ClinicId };
    case 'CLINIC_BRANCH':
      return { type: 'CLINIC_BRANCH', clinicBranchId: l.clinic_branch_id as ClinicBranchId };
  }
}

/** Perfis ativos do vínculo, com permissões e escopo, no tenant do cliente (RLS). */
export async function loadProfileGrants(
  client: pg.PoolClient,
  membershipId: string,
): Promise<ProfileGrant[]> {
  const { rows } = await client.query(PERFIS, [membershipId]);
  return rows.map((r) => linhaSchema.parse(r));
}

/** O que a sessão representa agora: perfis do vínculo e se o usuário tem MFA. */
export interface SessionSnapshot {
  readonly grants: readonly ProfileGrant[];
  readonly mfaEnabled: boolean;
}

/**
 * Carrega, sob RLS do tenant do token, os perfis do vínculo — a cada request, para que
 * revogações valham na hora. `null` = sessão inválida (vínculo, usuário ou tenant inativo,
 * vínculo de outro usuário ou de outro tenant).
 */
@Injectable()
export class SessionGrantsRepository {
  constructor(private readonly db: TenantDatabase) {}

  async load(subject: MemberAccess): Promise<SessionSnapshot | null> {
    return await this.db.run(subject.tenantId, async (c) => {
      const ativa = await c.query<{ mfa_enabled: boolean }>(SESSAO_ATIVA, [
        subject.membershipId,
        subject.userId,
      ]);
      const sessao = ativa.rows[0];
      if (sessao === undefined) {
        return null;
      }
      return {
        grants: await loadProfileGrants(c, subject.membershipId),
        mfaEnabled: sessao.mfa_enabled,
      };
    });
  }
}
