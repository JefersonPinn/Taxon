import { DomainError } from '../../../core/errors/domain-error.js';

export class ProfileNameTakenError extends DomainError {
  constructor() {
    super('PROFILE_NAME_TAKEN', 'CONFLICT', 'Já existe um perfil com esse nome.');
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class ProfileNotFoundError extends DomainError {
  constructor() {
    super('PROFILE_NOT_FOUND', 'NOT_FOUND', 'Perfil não encontrado.');
  }
}

/** Permissão de outra audiência, escopo incompatível ou perfil que não cabe no vínculo (RN-PRM-05). */
export class ProfileAudienceMismatchError extends DomainError {
  constructor() {
    super(
      'PROFILE_AUDIENCE_MISMATCH',
      'INVALID',
      'O perfil não combina com a permissão, o escopo ou o tipo do vínculo.',
    );
  }
}

/** Quem concede não tem a permissão com escopo TENANT (RN-PRM-11). */
export class PermissionNotGrantableError extends DomainError {
  constructor() {
    super(
      'PERMISSION_NOT_GRANTABLE',
      'FORBIDDEN',
      'Você não pode conceder permissões que não tem em todo o laboratório.',
    );
  }
}

/** Ninguém atribui nem remove os próprios perfis (RN-PRM-11). */
export class OwnProfilesLockedError extends DomainError {
  constructor() {
    super('OWN_PROFILES_LOCKED', 'FORBIDDEN', 'Você não pode alterar os próprios perfis.');
  }
}

export class MembershipNotFoundError extends DomainError {
  constructor() {
    super('MEMBERSHIP_NOT_FOUND', 'NOT_FOUND', 'Vínculo não encontrado.');
  }
}

export class MembershipProfileNotFoundError extends DomainError {
  constructor() {
    super('MEMBERSHIP_PROFILE_NOT_FOUND', 'NOT_FOUND', 'Atribuição não encontrada.');
  }
}

/** Perfil informado no corpo da atribuição não existe no tenant. */
export class AssignmentProfileNotFoundError extends DomainError {
  constructor() {
    super('ASSIGNMENT_PROFILE_NOT_FOUND', 'INVALID', 'O perfil informado não existe.');
  }
}

/** Unidade, clínica ou filial do escopo não existe no tenant. */
export class AssignmentScopeNotFoundError extends DomainError {
  constructor() {
    super('ASSIGNMENT_SCOPE_NOT_FOUND', 'INVALID', 'A unidade, clínica ou filial não existe.');
  }
}

export class ProfileInactiveError extends DomainError {
  constructor() {
    super('PROFILE_INACTIVE', 'INVALID', 'O perfil está desativado.');
  }
}

export class ProfileAlreadyAssignedError extends DomainError {
  constructor() {
    super('PROFILE_ALREADY_ASSIGNED', 'CONFLICT', 'O vínculo já tem esse perfil nesse escopo.');
  }
}
