import type {
  AssignProfileRequest,
  CredentialListQuery,
  CredentialView,
  StoredCredentialStatus,
  InvitationStatus,
  InvitationView,
  MemberType,
  MemberView,
  RecordStatus,
  MembershipProfileView,
  Page,
  PageQuery,
  PermissionAudience,
  PermissionCode,
  ProfileGrant,
  ProfileView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';

export const CREDENTIAL_REPOSITORY = Symbol('CREDENTIAL_REPOSITORY');

export interface NewCredential {
  readonly userId: string;
  readonly council: string;
  readonly uf: string;
  readonly number: string;
  readonly title: string | null;
}

/** Credencial com o status gravado, além do exibido (que pode ser EXPIRADA). */
export interface LockedCredential {
  readonly view: CredentialView;
  readonly storedStatus: StoredCredentialStatus;
}

/** Credenciais profissionais do tenant da transação (RLS). Datas vêm do banco. */
export interface CredentialRepository {
  /** Usuário do vínculo no tenant; `undefined` se o vínculo não existir. */
  userOfMembership(tx: Transaction, membershipId: string): Promise<string | undefined>;
  /** Lança `CredentialNumberTakenError` se conselho, UF e número já existirem no tenant. */
  create(tx: Transaction, tenantId: string, data: NewCredential): Promise<CredentialView>;
  findForUpdate(tx: Transaction, id: string): Promise<LockedCredential | undefined>;
  verify(
    tx: Transaction,
    id: string,
    verifiedBy: string,
    validUntil: string | null,
  ): Promise<CredentialView>;
  suspend(tx: Transaction, id: string): Promise<CredentialView>;
  /** A data já passou no fuso do laboratório (o último dia de validade ainda vale). */
  isPast(tx: Transaction, date: string): Promise<boolean>;
  list(tx: Transaction, query: CredentialListQuery): Promise<Page<CredentialView>>;
}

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
  /** A unidade, clínica ou filial do escopo existe no tenant (TENANT sempre existe). */
  scopeExists(tx: Transaction, input: AssignProfileRequest): Promise<boolean>;
}

export const INVITATION_REPOSITORY = Symbol('INVITATION_REPOSITORY');

export interface NewInvitation {
  readonly email: string;
  readonly memberType: MemberType;
  readonly profiles: readonly AssignProfileRequest[];
  readonly tokenHash: string;
  readonly invitedBy: string;
}

/** Convite achado pelo token, antes de abrir a transação no tenant dele. */
export interface InvitationLookup {
  readonly tenantId: string;
  readonly invitationId: string;
  readonly email: string;
  readonly status: InvitationStatus;
}

/** Convites do tenant da transação (RLS); o status é calculado com o relógio do banco. */
export interface InvitationRepository {
  /** Serializa convites concorrentes para o mesmo e-mail até o fim da transação. */
  lockEmail(tx: Transaction, email: string): Promise<void>;
  hasPending(tx: Transaction, email: string): Promise<boolean>;
  create(tx: Transaction, tenantId: string, data: NewInvitation): Promise<InvitationView>;
  findForUpdate(tx: Transaction, id: string): Promise<InvitationView | undefined>;
  revoke(tx: Transaction, id: string, userId: string): Promise<InvitationView>;
  markAccepted(tx: Transaction, id: string, userId: string): Promise<void>;
  list(tx: Transaction, page: PageQuery): Promise<Page<InvitationView>>;
  /** Sem tenant no contexto: o aceite chega só com o token. */
  findByTokenHash(tokenHash: string): Promise<InvitationLookup | undefined>;
}

export const MEMBER_REPOSITORY = Symbol('MEMBER_REPOSITORY');

/** Usuários (contas globais) e vínculos do tenant da transação. */
export interface MemberRepository {
  /** Algum usuário com esse e-mail já tem vínculo no tenant. */
  isMember(tx: Transaction, email: string): Promise<boolean>;
  /** Conta global com esse e-mail, em qualquer tenant. */
  userIdByEmail(tx: Transaction, email: string): Promise<string | undefined>;
  emailOf(tx: Transaction, userId: string): Promise<string | undefined>;
  /** Lança `AccountExistsError` se o e-mail já tiver conta. */
  createUser(
    tx: Transaction,
    user: {
      readonly id: string;
      readonly email: string;
      readonly name: string;
      readonly passwordHash: string;
    },
  ): Promise<void>;
  /** Lança `AlreadyMemberError` se o usuário já tiver vínculo no tenant. */
  createMembership(
    tx: Transaction,
    tenantId: string,
    membership: { readonly id: string; readonly userId: string; readonly memberType: MemberType },
  ): Promise<void>;
  findForUpdate(tx: Transaction, membershipId: string): Promise<MemberView | undefined>;
  setStatus(tx: Transaction, membershipId: string, status: RecordStatus): Promise<MemberView>;
  list(tx: Transaction, page: PageQuery): Promise<Page<MemberView>>;
}
