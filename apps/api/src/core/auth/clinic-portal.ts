import { Injectable, NotFoundException } from '@nestjs/common';
import {
  assertNever,
  can,
  clinicAccess,
  type ClinicAccess,
  type ClinicBranchId,
  type ClinicId,
  type PermissionCode,
  type ResourceScope,
  type ScopeGrant,
} from '@taxon/shared';
import { z } from 'zod';
import { TenantDatabase } from '../db/tenant-database.js';
import type { ResourceResolver } from './permission.decorators.js';
import type { AuthenticatedRequest } from './request-auth.js';

/** Clínica alvo de uma rota do portal: escolhida, deduzida, ambígua ou nenhuma. */
export type ClinicTarget =
  | { readonly kind: 'CLINIC'; readonly clinicId: string }
  | { readonly kind: 'AMBIGUOUS' }
  | { readonly kind: 'NONE' };

/**
 * Onde o usuário da clínica pode agir no portal (PLANEJAMENTO §6 e §15). Paciente e tutor são
 * da clínica: quem tem só uma filial alcança a clínica dela.
 */
@Injectable()
export class ClinicPortalAccess {
  constructor(private readonly db: TenantDatabase) {}

  access(request: AuthenticatedRequest, permission: PermissionCode): ClinicAccess {
    return clinicAccess(request.auth.grants, permission);
  }

  /** Clínicas alcançadas pela permissão, diretamente ou por uma filial. */
  async clinics(request: AuthenticatedRequest, permission: PermissionCode): Promise<string[]> {
    const { clinicIds, clinicBranchIds } = this.access(request, permission);
    const { rows } = await this.db.run(request.auth.tenantId, (c) =>
      c.query<{ clinic_id: string }>(
        'SELECT DISTINCT clinic_id FROM clinic_branches WHERE id = ANY($1::uuid[])',
        [clinicBranchIds],
      ),
    );
    return [...new Set<string>([...clinicIds, ...rows.map((r) => r.clinic_id)])];
  }

  /** Clínica informada (se for um id válido) ou a única alcançada pela permissão. */
  async target(
    request: AuthenticatedRequest,
    permission: PermissionCode,
    requested: unknown,
  ): Promise<ClinicTarget> {
    const informada = z.uuid().safeParse(requested);
    if (informada.success) {
      return { kind: 'CLINIC', clinicId: informada.data };
    }
    const clinicas = await this.clinics(request, permission);
    const [unica, ...outras] = clinicas;
    if (unica === undefined) return { kind: 'NONE' };
    return outras.length === 0 ? { kind: 'CLINIC', clinicId: unica } : { kind: 'AMBIGUOUS' };
  }

  /**
   * Escopo de um recurso da clínica: a clínica e, se o acesso vem de uma filial dela, essa filial,
   * para o guard reconhecer o perfil da filial.
   */
  async scopeOf(
    request: AuthenticatedRequest,
    permission: PermissionCode,
    clinicId: string,
  ): Promise<ResourceScope> {
    const clinica = clinicId as ClinicId;
    const { clinicIds, clinicBranchIds } = this.access(request, permission);
    if (clinicIds.includes(clinica)) {
      return { clinicId: clinica };
    }
    const { rows } = await this.db.run(request.auth.tenantId, (c) =>
      c.query<{ id: string }>(
        `SELECT id FROM clinic_branches WHERE clinic_id = $1 AND id = ANY($2::uuid[])
          ORDER BY id LIMIT 1`,
        [clinica, clinicBranchIds],
      ),
    );
    const filial = rows[0]?.id;
    return filial === undefined
      ? { clinicId: clinica }
      : { clinicId: clinica, clinicBranchId: filial as ClinicBranchId };
  }

  /** Clínica da filial informada; filial inexistente no tenant (ou id inválido) dá `undefined`. */
  async branchClinic(
    request: AuthenticatedRequest,
    branchId: unknown,
  ): Promise<string | undefined> {
    const valido = z.uuid().safeParse(branchId);
    if (!valido.success) {
      return undefined;
    }
    const { rows } = await this.db.run(request.auth.tenantId, (c) =>
      c.query<{ clinic_id: string }>('SELECT clinic_id FROM clinic_branches WHERE id = $1', [
        valido.data,
      ]),
    );
    return rows[0]?.clinic_id;
  }

  /**
   * RN-PAT-01: para quem tem a permissão em alguma clínica, recurso de outra clínica não existe
   * (404, não 403). Sem a permissão em lugar nenhum, segue para o guard responder 403.
   */
  concealForeign(
    request: AuthenticatedRequest,
    permission: PermissionCode,
    scope: ResourceScope,
  ): ResourceScope {
    const { clinicIds, clinicBranchIds } = this.access(request, permission);
    const temEmAlgumaClinica = clinicIds.length + clinicBranchIds.length > 0;
    if (temEmAlgumaClinica && !can(request.auth.grants, permission, scope)) {
      throw new NotFoundException();
    }
    return scope;
  }

  /** Clínica dona da linha `id` da tabela, visível no tenant (RLS) ou 404. */
  async ownerOf(
    request: AuthenticatedRequest,
    table: ClinicOwnedTable,
    id: unknown,
  ): Promise<string> {
    const valido = z.uuid().safeParse(id);
    if (!valido.success) {
      throw new NotFoundException();
    }
    const { rows } = await this.db.run(request.auth.tenantId, (c) =>
      c.query<{ clinic_id: string }>(`SELECT clinic_id FROM ${table} WHERE id = $1`, [valido.data]),
    );
    const dono = rows[0]?.clinic_id;
    if (dono === undefined) {
      throw new NotFoundException();
    }
    return dono;
  }
}

export type ClinicOwnedTable = 'patients' | 'tutors';

/** Resolver de recurso da clínica pelo `:id` da rota, para a permissão dada. */
export function clinicOwnedResolver(table: ClinicOwnedTable, permission: PermissionCode) {
  @Injectable()
  class ClinicOwnedResolver implements ResourceResolver {
    constructor(readonly portal: ClinicPortalAccess) {}

    async resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
      const dono = await this.portal.ownerOf(request, table, request.params.id);
      return this.portal.concealForeign(
        request,
        permission,
        await this.portal.scopeOf(request, permission, dono),
      );
    }
  }
  return ClinicOwnedResolver;
}

const recursoDo = (scope: ScopeGrant): ResourceScope => {
  switch (scope.type) {
    case 'TENANT':
      return {};
    case 'LAB_UNIT':
      return { labUnitIds: [scope.labUnitId] };
    case 'CLINIC':
      return { clinicId: scope.clinicId };
    case 'CLINIC_BRANCH':
      return { clinicBranchId: scope.clinicBranchId };
    default:
      return assertNever(scope);
  }
};

/**
 * Listas que não pertencem a um recurso (listas de apoio, listagem do portal filtrada no SQL):
 * basta ter a permissão em algum escopo.
 */
export function grantedAnywhereResolver(permission: PermissionCode) {
  @Injectable()
  class GrantedAnywhereResolver implements ResourceResolver {
    resolve(request: AuthenticatedRequest): Promise<ResourceScope> {
      const concessao = request.auth.grants.find((g) => g.permissions.includes(permission));
      return Promise.resolve(concessao === undefined ? {} : recursoDo(concessao.scope));
    }
  }
  return GrantedAnywhereResolver;
}
