import { describe, expect, it } from 'vitest';
import type { DomainError } from '../../../core/errors/domain-error.js';
import {
  AssignmentProfileNotFoundError,
  AssignmentScopeNotFoundError,
  MembershipNotFoundError,
  MembershipProfileNotFoundError,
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
  ])('%s tem código, tipo e mensagem estáveis', (erro, code, kind, message) => {
    expect({ code: erro.code, kind: erro.kind, message: erro.message }).toEqual({
      code,
      kind,
      message,
    });
  });
});
