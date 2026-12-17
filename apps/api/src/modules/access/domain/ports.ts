import type {
  AssignProfileRequest,
  MemberType,
  MembershipProfileView,
  Page,
  PageQuery,
  PermissionAudience,
  PermissionCode,
  ProfileGrant,
  ProfileView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

export const PROFILE_REPOSITORY = Symbol('PROFILE_REPOSITORY');

export interface NewProfile {
  readonly name: string;
  readonly audience: PermissionAudience;
  readonly permissions: readonly PermissionCode[];
}

/** Perfis de acesso do tenant da transação (RLS). */
export interface ProfileRepository {
  /** Lança `ProfileNameTakenError` se o nome já existir no tenant. */
  create(tx: Transaction, tenantId: string, data: NewProfile): Promise<ProfileView>;
  /** Trava a linha (`FOR UPDATE`); `undefined` se não existir no tenant. */
  findForUpdate(tx: Transaction, id: string): Promise<ProfileView | undefined>;
  /** Lança `ProfileNameTakenError` se o novo nome já existir no tenant. */
  update(
    tx: Transaction,
    id: string,
    data: { readonly name: string; readonly isActive: boolean },
  ): Promise<ProfileView>;
  replacePermissions(
    tx: Transaction,
    tenantId: string,
    id: string,
    permissions: readonly PermissionCode[],
  ): Promise<ProfileView>;
  list(tx: Transaction, page: PageQuery): Promise<Page<ProfileView>>;
}

export const MEMBERSHIP_PROFILE_REPOSITORY = Symbol('MEMBERSHIP_PROFILE_REPOSITORY');

/** Atribuições de perfil aos vínculos do tenant da transação (RLS). */
export interface MembershipProfileRepository {
  /** Tipo do vínculo, travado contra mudança concorrente; `undefined` se não existir. */
  memberType(tx: Transaction, membershipId: string): Promise<MemberType | undefined>;
  /** Perfis ativos do vínculo, com permissões e escopo (base do RN-PRM-11). */
  grantsOf(tx: Transaction, membershipId: string): Promise<readonly ProfileGrant[]>;
  list(tx: Transaction, membershipId: string): Promise<readonly MembershipProfileView[]>;
  isAssigned(tx: Transaction, membershipId: string, input: AssignProfileRequest): Promise<boolean>;
  /** Lança `AssignmentScopeNotFoundError` se a unidade, clínica ou filial não existir. */
  create(
    tx: Transaction,
    tenantId: string,
    membershipId: string,
    input: AssignProfileRequest,
  ): Promise<MembershipProfileView>;
  findForUpdate(
    tx: Transaction,
    membershipId: string,
    id: string,
  ): Promise<MembershipProfileView | undefined>;
  delete(tx: Transaction, id: string): Promise<void>;
}
