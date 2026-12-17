import { DomainError } from '../../../core/errors/domain-error.js';

export class CredentialNumberTakenError extends DomainError {
  constructor() {
    super(
      'CREDENTIAL_NUMBER_TAKEN',
      'CONFLICT',
      'Esse número já está cadastrado nesse conselho e UF.',
    );
  }
}

/** Inexistente ou de outro tenant: a mesma resposta, sem revelar existência. */
export class CredentialNotFoundError extends DomainError {
  constructor() {
    super('CREDENTIAL_NOT_FOUND', 'NOT_FOUND', 'Credencial não encontrada.');
  }
}

/** Vínculo informado no corpo do cadastro não existe no tenant. */
export class CredentialMembershipNotFoundError extends DomainError {
  constructor() {
    super(
      'CREDENTIAL_MEMBERSHIP_NOT_FOUND',
      'INVALID',
      'O usuário informado não pertence ao laboratório.',
    );
  }
}

/** Só a suspensão tem estado de onde não sai (RN-PRM-12). */
export class CredentialInvalidTransitionError extends DomainError {
  constructor() {
    super('CREDENTIAL_INVALID_TRANSITION', 'CONFLICT', 'A credencial já está suspensa.');
  }
}

/** Ninguém habilita nem bloqueia a própria assinatura (RN-PRM-12). */
export class OwnCredentialLockedError extends DomainError {
  constructor() {
    super(
      'OWN_CREDENTIAL_LOCKED',
      'FORBIDDEN',
      'Você não pode verificar nem suspender a própria credencial.',
    );
  }
}

export class CredentialValidityPastError extends DomainError {
  constructor() {
    super('CREDENTIAL_VALIDITY_PAST', 'INVALID', 'A validade informada já passou.');
  }
}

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

/** Token desconhecido ou de laboratório inativo: a mesma resposta. */
export class InvitationNotFoundError extends DomainError {
  constructor() {
    super('INVITATION_NOT_FOUND', 'NOT_FOUND', 'Convite não encontrado.');
  }
}

export class InvitationNotPendingError extends DomainError {
  constructor() {
    super('INVITATION_NOT_PENDING', 'CONFLICT', 'O convite já foi aceito, revogado ou expirou.');
  }
}

export class InvitationPendingError extends DomainError {
  constructor() {
    super('INVITATION_PENDING', 'CONFLICT', 'Já existe um convite pendente para esse e-mail.');
  }
}

export class AlreadyMemberError extends DomainError {
  constructor() {
    super('ALREADY_MEMBER', 'CONFLICT', 'Esse e-mail já pertence a um usuário do laboratório.');
  }
}

/** Quem já tem conta aceita logado (`accept-as-member`), sem criar outra senha. */
export class AccountExistsError extends DomainError {
  constructor() {
    super(
      'ACCOUNT_EXISTS',
      'CONFLICT',
      'Esse e-mail já tem conta. Entre com ela para aceitar o convite.',
    );
  }
}

export class InvitationEmailMismatchError extends DomainError {
  constructor() {
    super('INVITATION_EMAIL_MISMATCH', 'FORBIDDEN', 'O convite foi enviado para outro e-mail.');
  }
}

/** Ninguém desativa nem reativa o próprio vínculo. */
export class OwnMembershipLockedError extends DomainError {
  constructor() {
    super('OWN_MEMBERSHIP_LOCKED', 'FORBIDDEN', 'Você não pode alterar o próprio vínculo.');
  }
}

export class ProfileAlreadyAssignedError extends DomainError {
  constructor() {
    super('PROFILE_ALREADY_ASSIGNED', 'CONFLICT', 'O vínculo já tem esse perfil nesse escopo.');
  }
}
