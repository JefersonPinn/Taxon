import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  AccountExistsError,
  AlreadyMemberError,
  AssignmentProfileNotFoundError,
  AssignmentScopeNotFoundError,
  CredentialInvalidTransitionError,
  CredentialMembershipNotFoundError,
  CredentialNotFoundError,
  CredentialNumberTakenError,
  CredentialValidityPastError,
  OwnCredentialLockedError,
  InvitationEmailMismatchError,
  InvitationNotFoundError,
  InvitationNotPendingError,
  InvitationPendingError,
  MembershipNotFoundError,
  MembershipProfileNotFoundError,
  OwnMembershipLockedError,
  OwnProfilesLockedError,
  PermissionNotGrantableError,
  ProfileAlreadyAssignedError,
  ProfileAudienceMismatchError,
  ProfileInactiveError,
  ProfileNameTakenError,
  ProfileNotFoundError,
} from './errors.js';

// code e kind são contrato da API (problem+json e status HTTP); a mensagem é o texto ao usuário.
describe('erros de domínio de acesso', () => {
  it.each<[DomainError, string, string, string]>([
    [
      new ProfileNameTakenError(),
      'PROFILE_NAME_TAKEN',
      'CONFLICT',
      'Já existe um perfil com esse nome.',
    ],
    [new ProfileNotFoundError(), 'PROFILE_NOT_FOUND', 'NOT_FOUND', 'Perfil não encontrado.'],
    [
      new ProfileAudienceMismatchError(),
      'PROFILE_AUDIENCE_MISMATCH',
      'INVALID',
      'O perfil não combina com a permissão, o escopo ou o tipo do vínculo.',
    ],
    [
      new PermissionNotGrantableError(),
      'PERMISSION_NOT_GRANTABLE',
      'FORBIDDEN',
      'Você não pode conceder permissões que não tem em todo o laboratório.',
    ],
    [
      new OwnProfilesLockedError(),
      'OWN_PROFILES_LOCKED',
      'FORBIDDEN',
      'Você não pode alterar os próprios perfis.',
    ],
    [new MembershipNotFoundError(), 'MEMBERSHIP_NOT_FOUND', 'NOT_FOUND', 'Vínculo não encontrado.'],
    [
      new MembershipProfileNotFoundError(),
      'MEMBERSHIP_PROFILE_NOT_FOUND',
      'NOT_FOUND',
      'Atribuição não encontrada.',
    ],
    [
      new AssignmentProfileNotFoundError(),
      'ASSIGNMENT_PROFILE_NOT_FOUND',
      'INVALID',
      'O perfil informado não existe.',
    ],
    [
      new AssignmentScopeNotFoundError(),
      'ASSIGNMENT_SCOPE_NOT_FOUND',
      'INVALID',
      'A unidade, clínica ou filial não existe.',
    ],
    [new ProfileInactiveError(), 'PROFILE_INACTIVE', 'INVALID', 'O perfil está desativado.'],
    [
      new ProfileAlreadyAssignedError(),
      'PROFILE_ALREADY_ASSIGNED',
      'CONFLICT',
      'O vínculo já tem esse perfil nesse escopo.',
    ],
    [new InvitationNotFoundError(), 'INVITATION_NOT_FOUND', 'NOT_FOUND', 'Convite não encontrado.'],
    [
      new InvitationNotPendingError(),
      'INVITATION_NOT_PENDING',
      'CONFLICT',
      'O convite já foi aceito, revogado ou expirou.',
    ],
    [
      new InvitationPendingError(),
      'INVITATION_PENDING',
      'CONFLICT',
      'Já existe um convite pendente para esse e-mail.',
    ],
    [
      new AlreadyMemberError(),
      'ALREADY_MEMBER',
      'CONFLICT',
      'Esse e-mail já pertence a um usuário do laboratório.',
    ],
    [
      new AccountExistsError(),
      'ACCOUNT_EXISTS',
      'CONFLICT',
      'Esse e-mail já tem conta. Entre com ela para aceitar o convite.',
    ],
    [
      new InvitationEmailMismatchError(),
      'INVITATION_EMAIL_MISMATCH',
      'FORBIDDEN',
      'O convite foi enviado para outro e-mail.',
    ],
    [
      new OwnMembershipLockedError(),
      'OWN_MEMBERSHIP_LOCKED',
      'FORBIDDEN',
      'Você não pode alterar o próprio vínculo.',
    ],
    [
      new CredentialNumberTakenError(),
      'CREDENTIAL_NUMBER_TAKEN',
      'CONFLICT',
      'Esse número já está cadastrado nesse conselho e UF.',
    ],
    [
      new CredentialNotFoundError(),
      'CREDENTIAL_NOT_FOUND',
      'NOT_FOUND',
      'Credencial não encontrada.',
    ],
    [
      new CredentialMembershipNotFoundError(),
      'CREDENTIAL_MEMBERSHIP_NOT_FOUND',
      'INVALID',
      'O usuário informado não pertence ao laboratório.',
    ],
    [
      new CredentialInvalidTransitionError(),
      'CREDENTIAL_INVALID_TRANSITION',
      'CONFLICT',
      'A credencial já está suspensa.',
    ],
    [
      new OwnCredentialLockedError(),
      'OWN_CREDENTIAL_LOCKED',
      'FORBIDDEN',
      'Você não pode verificar nem suspender a própria credencial.',
    ],
    [
      new CredentialValidityPastError(),
      'CREDENTIAL_VALIDITY_PAST',
      'INVALID',
      'A validade informada já passou.',
    ],
  ])('%s tem código, tipo e mensagem estáveis', (erro, code, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
