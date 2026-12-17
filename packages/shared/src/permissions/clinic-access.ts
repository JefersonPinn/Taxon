import type { ClinicBranchId, ClinicId } from '../domain/ids.js';
import type { ProfileGrant } from './authorize.js';
import type { PermissionCode } from './catalog.js';

/** Clínicas e filiais em que uma permissão de clínica vale para o usuário. */
export interface ClinicAccess {
  readonly clinicIds: readonly ClinicId[];
  readonly clinicBranchIds: readonly ClinicBranchId[];
}

export function clinicAccess(
  grants: readonly ProfileGrant[],
  permission: PermissionCode,
): ClinicAccess {
  const clinicas = new Set<ClinicId>();
  const filiais = new Set<ClinicBranchId>();
  for (const { permissions, scope } of grants) {
    if (!permissions.includes(permission)) continue;
    if (scope.type === 'CLINIC') clinicas.add(scope.clinicId);
    if (scope.type === 'CLINIC_BRANCH') filiais.add(scope.clinicBranchId);
  }
  return { clinicIds: [...clinicas], clinicBranchIds: [...filiais] };
}
