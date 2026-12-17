import {
  audienceMismatches,
  scopeAllowedForAudience,
  ungrantable,
  type MemberType,
  type PermissionAudience,
  type PermissionCode,
  type ProfileGrant,
  type ScopeType,
} from '@taxon/shared';
import {
  PermissionNotGrantableError,
  ProfileAudienceMismatchError,
  ProfileInactiveError,
} from './errors.js';

/** Quem concede precisa ter as permissões com escopo TENANT (RN-PRM-11). */
export function assertGrantable(
  granter: readonly ProfileGrant[],
  permissions: readonly PermissionCode[],
): void {
  if (ungrantable(granter, permissions).length > 0) {
    throw new PermissionNotGrantableError();
  }
}

/** O perfil só aceita permissões da sua audiência (RN-PRM-05). */
export function assertSameAudience(
  audience: PermissionAudience,
  permissions: readonly PermissionCode[],
): void {
  if (audienceMismatches(audience, permissions).length > 0) {
    throw new ProfileAudienceMismatchError();
  }
}

/** Perfil ativo, da audiência do vínculo e com escopo compatível (RN-PRM-05). */
export function assertAssignable(
  memberType: MemberType,
  profile: { readonly audience: PermissionAudience; readonly isActive: boolean },
  scope: ScopeType,
): void {
  if (!profile.isActive) {
    throw new ProfileInactiveError();
  }
  if (profile.audience !== memberType || !scopeAllowedForAudience(profile.audience, scope)) {
    throw new ProfileAudienceMismatchError();
  }
}
