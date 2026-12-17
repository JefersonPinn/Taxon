import { describe, expect, it } from 'vitest';
import type { ClinicBranchId, ClinicId, LabUnitId, ProfileId } from '../domain/ids.js';
import type { ProfileGrant, ScopeGrant } from './authorize.js';
import type { PermissionCode } from './catalog.js';
import { clinicAccess } from './clinic-access.js';

const grant = (permissions: readonly PermissionCode[], scope: ScopeGrant): ProfileGrant => ({
  profileId: 'p' as ProfileId,
  profileName: 'Perfil',
  permissions,
  scope,
});
const clinica = (id: string): ScopeGrant => ({ type: 'CLINIC', clinicId: id as ClinicId });
const filial = (id: string): ScopeGrant => ({
  type: 'CLINIC_BRANCH',
  clinicBranchId: id as ClinicBranchId,
});

describe('clinicAccess: onde a permissão vale no portal da clínica', () => {
  it('junta clínicas e filiais dos perfis que têm a permissão, sem repetir', () => {
    const grants = [
      grant(['clinic.patient.read'], clinica('C1')),
      grant(['clinic.patient.read', 'clinic.order.read'], filial('F1')),
      grant(['clinic.patient.read'], clinica('C1')),
      grant(['clinic.order.read'], clinica('C2')),
    ];

    expect(clinicAccess(grants, 'clinic.patient.read')).toEqual({
      clinicIds: ['C1'],
      clinicBranchIds: ['F1'],
    });
  });

  it('ignora escopos de laboratório e perfis sem a permissão', () => {
    const grants = [
      grant(['order.read'], { type: 'TENANT' }),
      grant(['order.read'], { type: 'LAB_UNIT', labUnitId: 'U1' as LabUnitId }),
      grant(['clinic.order.read'], filial('F9')),
    ];

    expect(clinicAccess(grants, 'clinic.patient.write')).toEqual({
      clinicIds: [],
      clinicBranchIds: [],
    });
  });
});
