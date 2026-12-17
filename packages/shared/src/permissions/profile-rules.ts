import type { ScopeType } from '../domain/enums.js';
import type { ProfileGrant } from './authorize.js';
import { findPermission, type PermissionAudience, type PermissionCode } from './catalog.js';

/**
 * Regras de composição de perfil (PLANEJAMENTO §6.2). Violações são recusadas com o código
 * `PROFILE_AUDIENCE_MISMATCH` pelo domínio da API e pelo trigger do banco.
 */

const ESCOPOS_POR_AUDIENCIA: Readonly<Record<PermissionAudience, readonly ScopeType[]>> = {
  LAB: ['TENANT', 'LAB_UNIT'],
  CLINIC: ['CLINIC', 'CLINIC_BRANCH'],
};

/** Permissões que não pertencem à audiência do perfil. */
export function audienceMismatches(
  audience: PermissionAudience,
  permissions: readonly PermissionCode[],
): PermissionCode[] {
  return permissions.filter((code) => findPermission(code).audience !== audience);
}

/**
 * Permissões que quem concede não pode conceder (RN-PRM-11): uma permissão LAB exige que ele a
 * tenha com escopo TENANT; uma CLINIC exige `clinic.manage` com escopo TENANT, porque o
 * laboratório administra os usuários das clínicas sem ter, ele mesmo, permissões de clínica.
 */
export function ungrantable(
  granter: readonly ProfileGrant[],
  permissions: readonly PermissionCode[],
): PermissionCode[] {
  const tidas = new Set(
    granter.filter((p) => p.scope.type === 'TENANT').flatMap((p) => p.permissions),
  );
  return permissions.filter((code) =>
    findPermission(code).audience === 'LAB' ? !tidas.has(code) : !tidas.has('clinic.manage'),
  );
}

export function scopeAllowedForAudience(audience: PermissionAudience, scope: ScopeType): boolean {
  return ESCOPOS_POR_AUDIENCIA[audience].includes(scope);
}
