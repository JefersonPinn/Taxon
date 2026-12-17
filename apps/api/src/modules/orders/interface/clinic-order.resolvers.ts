import { Injectable } from '@nestjs/common';
import type { ClinicBranchId, ClinicId, PermissionCode, ResourceScope } from '@taxon/shared';
import { ClinicPortalAccess, grantedAnywhereResolver } from '../../../core/auth/clinic-portal.js';
import type { ResourceResolver } from '../../../core/auth/permission.decorators.js';
import type { AuthenticatedRequest } from '../../../core/auth/request-auth.js';
import { OrderScopeResolver } from './order-scope.resolvers.js';

/** Pedido pelo `:id`: escopo do pedido; de outra clínica, 404 para a clínica (RN-PAT-01). */
function clinicOrderResolver(permission: PermissionCode) {
  @Injectable()
  class ClinicOrderResolver implements ResourceResolver {
    constructor(
      readonly portal: ClinicPortalAccess,
      readonly orders: OrderScopeResolver,
    ) {}

    async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
      return this.portal.concealForeign(request, permission, await this.orders.resolve(request));
    }
  }
  return ClinicOrderResolver;
}

/** Filial escolhida pelo usuário (corpo ou query): vale na filial e na clínica dela. */
function branchTargetResolver(source: 'body' | 'query') {
  @Injectable()
  class BranchTargetResolver implements ResourceResolver {
    constructor(readonly portal: ClinicPortalAccess) {}

    async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
      const filial = branchFrom(request, source);
      const clinica = await this.portal.branchClinic(request, filial);
      return clinica === undefined
        ? {}
        : { clinicId: clinica as ClinicId, clinicBranchId: filial as ClinicBranchId };
    }
  }
  return BranchTargetResolver;
}

export function branchFrom(request: AuthenticatedRequest, source: 'body' | 'query'): unknown {
  const origem: unknown = source === 'body' ? request.body : request.query;
  return typeof origem === 'object' && origem !== null && 'clinicBranchId' in origem
    ? origem.clinicBranchId
    : undefined;
}

export const ClinicOrderReadResolver = clinicOrderResolver('clinic.order.read');
export const ClinicOrderCancelResolver = clinicOrderResolver('clinic.order.cancel');
export const BodyBranchResolver = branchTargetResolver('body');
export const QueryBranchResolver = branchTargetResolver('query');
export const ClinicOrderReadAnywhere = grantedAnywhereResolver('clinic.order.read');
export const ClinicOrderCreateAnywhere = grantedAnywhereResolver('clinic.order.create');
export const OrderCreateAnywhere = grantedAnywhereResolver('order.create');

export const CLINIC_ORDER_RESOLVERS = [
  ClinicOrderReadResolver,
  ClinicOrderCancelResolver,
  BodyBranchResolver,
  QueryBranchResolver,
  ClinicOrderReadAnywhere,
  ClinicOrderCreateAnywhere,
  OrderCreateAnywhere,
];
