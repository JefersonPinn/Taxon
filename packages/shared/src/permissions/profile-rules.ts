import type { ScopeType } from '../domain/enums.js';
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

export function scopeAllowedForAudience(audience: PermissionAudience, scope: ScopeType): boolean {
  return ESCOPOS_POR_AUDIENCIA[audience].includes(scope);
}
