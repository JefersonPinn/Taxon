import { assertNever } from '../assert-never.js';
import type { ClinicBranchId, ClinicId, LabUnitId, ProfileId } from '../domain/ids.js';
import type { PermissionCode } from './catalog.js';

export type ScopeGrant =
  | { readonly type: 'TENANT' }
  | { readonly type: 'LAB_UNIT'; readonly labUnitId: LabUnitId }
  | { readonly type: 'CLINIC'; readonly clinicId: ClinicId }
  | { readonly type: 'CLINIC_BRANCH'; readonly clinicBranchId: ClinicBranchId };

export interface ProfileGrant {
  readonly profileId: ProfileId;
  readonly profileName: string;
  readonly permissions: readonly PermissionCode[];
  readonly scope: ScopeGrant;
}

/** O que o resolver do endpoint informa sobre o recurso. Vazio = recurso de nível tenant. */
export interface ResourceScope {
  readonly labUnitIds?: readonly LabUnitId[];
  readonly clinicId?: ClinicId;
  readonly clinicBranchId?: ClinicBranchId;
}

export type Authorization =
  | {
      readonly allowed: true;
      readonly grantingProfiles: readonly { readonly id: ProfileId; readonly name: string }[];
      readonly scopesUsed: readonly ScopeGrant[];
    }
  | { readonly allowed: false };

function covers(scope: ScopeGrant, resource: ResourceScope): boolean {
  switch (scope.type) {
    case 'TENANT':
      return true;
    case 'LAB_UNIT':
      return resource.labUnitIds?.includes(scope.labUnitId) ?? false;
    case 'CLINIC':
      return resource.clinicId === scope.clinicId;
    case 'CLINIC_BRANCH':
      return resource.clinicBranchId === scope.clinicBranchId;
    default:
      return assertNever(scope);
  }
}

export function authorize(
  grants: readonly ProfileGrant[],
  permission: PermissionCode,
  resource: ResourceScope,
): Authorization {
  const concedentes = grants.filter(
    (g) => g.permissions.includes(permission) && covers(g.scope, resource),
  );
  if (concedentes.length === 0) {
    return { allowed: false };
  }
  return {
    allowed: true,
    grantingProfiles: concedentes.map((g) => ({ id: g.profileId, name: g.profileName })),
    scopesUsed: concedentes.map((g) => g.scope),
  };
}

export function can(
  grants: readonly ProfileGrant[],
  permission: PermissionCode,
  resource: ResourceScope,
): boolean {
  return authorize(grants, permission, resource).allowed;
}
