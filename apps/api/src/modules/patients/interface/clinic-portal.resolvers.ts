import { Injectable } from '@nestjs/common';
import type { PermissionCode, ResourceScope } from '@taxon/shared';
import { ClinicPortalAccess, clinicOwnedResolver } from '../../../core/auth/clinic-portal.js';
import type { ResourceResolver } from '../../../core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../core/auth/request-auth.js';
import { ClinicRequiredError } from '../domain/errors.js';

/** Clínica informada na rota ou no corpo; com acesso a mais de uma, informar é obrigatório. */
export async function clinicTarget(
  portal: ClinicPortalAccess,
  request: AuthenticatedRequest,
  permission: PermissionCode,
): Promise<string | undefined> {
  const corpo: unknown = request.body;
  const informada =
    request.method === 'GET'
      ? request.query.clinicId
      : typeof corpo === 'object' && corpo !== null && 'clinicId' in corpo
        ? corpo.clinicId
        : undefined;
  const alvo = await portal.target(request, permission, informada);
  if (alvo.kind === 'AMBIGUOUS') {
    throw new ClinicRequiredError();
  }
  return alvo.kind === 'CLINIC' ? alvo.clinicId : undefined;
}

function clinicTargetResolver(permission: PermissionCode) {
  @Injectable()
  class ClinicTargetResolver implements ResourceResolver {
    constructor(readonly portal: ClinicPortalAccess) {}

    async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
      const clinica = await clinicTarget(this.portal, request, permission);
      return clinica === undefined ? {} : await this.portal.scopeOf(request, permission, clinica);
    }
  }
  return ClinicTargetResolver;
}

export const ClinicReadTargetResolver = clinicTargetResolver('clinic.patient.read');
export const ClinicWriteTargetResolver = clinicTargetResolver('clinic.patient.write');
export const ClinicPatientReadResolver = clinicOwnedResolver('patients', 'clinic.patient.read');
export const ClinicPatientWriteResolver = clinicOwnedResolver('patients', 'clinic.patient.write');
export const ClinicTutorReadResolver = clinicOwnedResolver('tutors', 'clinic.patient.read');
export const ClinicTutorWriteResolver = clinicOwnedResolver('tutors', 'clinic.patient.write');

export const CLINIC_PORTAL_RESOLVERS = [
  ClinicReadTargetResolver,
  ClinicWriteTargetResolver,
  ClinicPatientReadResolver,
  ClinicPatientWriteResolver,
  ClinicTutorReadResolver,
  ClinicTutorWriteResolver,
];
