import { Inject, Injectable } from '@nestjs/common';
import type {
  AssignProfileRequest,
  MemberType,
  MembershipProfileView,
  ProfileGrant,
  ScopeType,
} from '@taxon/shared';
import { loadProfileGrants } from '../../../core/auth/session-grants.repository.js';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { AssignmentScopeNotFoundError } from '../domain/errors.js';
import type { MembershipProfileRepository } from '../domain/ports.js';

interface AssignmentRow {
  readonly id: string;
  readonly profile_id: string;
  readonly profile_name: string;
  readonly scope_type: ScopeType;
  readonly lab_unit_id: string | null;
  readonly clinic_id: string | null;
  readonly clinic_branch_id: string | null;
}

const SELECT = `
  SELECT mp.id, mp.profile_id, ap.name AS profile_name, mp.scope_type,
         mp.lab_unit_id, mp.clinic_id, mp.clinic_branch_id
    FROM membership_profiles mp
    JOIN access_profiles ap ON ap.tenant_id = mp.tenant_id AND ap.id = mp.profile_id`;

const toView = (r: AssignmentRow): MembershipProfileView => ({
  id: r.id,
  profileId: r.profile_id,
  profileName: r.profile_name,
  scopeType: r.scope_type,
  labUnitId: r.lab_unit_id,
  clinicId: r.clinic_id,
  clinicBranchId: r.clinic_branch_id,
});

const FKS_DE_ESCOPO = new Set([
  'membership_profiles_lab_unit_fk',
  'membership_profiles_clinic_fk',
  'membership_profiles_branch_fk',
]);

const escopoInexistente = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23503' &&
  typeof erro.constraint === 'string' &&
  FKS_DE_ESCOPO.has(erro.constraint);

/** As colunas de escopo na ordem da tabela: só a do tipo escolhido fica preenchida. */
const colunas = (input: AssignProfileRequest): [string | null, string | null, string | null] => [
  input.scopeType === 'LAB_UNIT' ? input.labUnitId : null,
  input.scopeType === 'CLINIC' ? input.clinicId : null,
  input.scopeType === 'CLINIC_BRANCH' ? input.clinicBranchId : null,
];

@Injectable()
export class PgMembershipProfileRepository implements MembershipProfileRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async memberType(tx: Transaction, membershipId: string): Promise<MemberType | undefined> {
    const { rows } = await tx.query<{ member_type: MemberType }>(
      'SELECT member_type FROM memberships WHERE id = $1 FOR SHARE',
      [membershipId],
    );
    return rows[0]?.member_type;
  }

  async grantsOf(tx: Transaction, membershipId: string): Promise<readonly ProfileGrant[]> {
    return await loadProfileGrants(tx, membershipId);
  }

  async list(tx: Transaction, membershipId: string): Promise<readonly MembershipProfileView[]> {
    const { rows } = await tx.query<AssignmentRow>(
      `${SELECT} WHERE mp.membership_id = $1 ORDER BY mp.id`,
      [membershipId],
    );
    return rows.map(toView);
  }

  async isAssigned(
    tx: Transaction,
    membershipId: string,
    input: AssignProfileRequest,
  ): Promise<boolean> {
    const { rows } = await tx.query(
      `SELECT 1 FROM membership_profiles
        WHERE membership_id = $1 AND profile_id = $2 AND scope_type = $3
          AND lab_unit_id IS NOT DISTINCT FROM $4::uuid
          AND clinic_id IS NOT DISTINCT FROM $5::uuid
          AND clinic_branch_id IS NOT DISTINCT FROM $6::uuid`,
      [membershipId, input.profileId, input.scopeType, ...colunas(input)],
    );
    return rows.length > 0;
  }

  async create(
    tx: Transaction,
    tenantId: string,
    membershipId: string,
    input: AssignProfileRequest,
  ): Promise<MembershipProfileView> {
    const id = this.ids.next();
    try {
      await tx.query(
        `INSERT INTO membership_profiles
           (tenant_id, id, membership_id, profile_id, scope_type,
            lab_unit_id, clinic_id, clinic_branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [tenantId, id, membershipId, input.profileId, input.scopeType, ...colunas(input)],
      );
    } catch (erro) {
      if (escopoInexistente(erro)) {
        throw new AssignmentScopeNotFoundError();
      }
      throw erro;
    }
    const criada = await this.find(tx, membershipId, id, '');
    if (criada === undefined) {
      throw new Error('atribuição não retornada pelo banco');
    }
    return criada;
  }

  async findForUpdate(
    tx: Transaction,
    membershipId: string,
    id: string,
  ): Promise<MembershipProfileView | undefined> {
    return await this.find(tx, membershipId, id, 'FOR UPDATE OF mp');
  }

  async delete(tx: Transaction, id: string): Promise<void> {
    await tx.query('DELETE FROM membership_profiles WHERE id = $1', [id]);
  }

  async scopeExists(tx: Transaction, input: AssignProfileRequest): Promise<boolean> {
    const tabela = {
      TENANT: null,
      LAB_UNIT: 'lab_units',
      CLINIC: 'clinics',
      CLINIC_BRANCH: 'clinic_branches',
    }[input.scopeType];
    const id = colunas(input).find((c) => c !== null);
    if (tabela === null || id === undefined) {
      return true;
    }
    const { rows } = await tx.query(`SELECT 1 FROM ${tabela} WHERE id = $1`, [id]);
    return rows.length > 0;
  }

  private async find(
    tx: Transaction,
    membershipId: string,
    id: string,
    trava: '' | 'FOR UPDATE OF mp',
  ): Promise<MembershipProfileView | undefined> {
    const { rows } = await tx.query<AssignmentRow>(
      `${SELECT} WHERE mp.membership_id = $1 AND mp.id = $2 ${trava}`,
      [membershipId, id],
    );
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }
}
