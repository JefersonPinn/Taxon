import { ForbiddenException } from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import {
  can,
  type ClinicBranchId,
  type ClinicId,
  type LabUnitId,
  type PermissionCode,
  type ProfileGrant,
  type ProfileId,
  type ResourceScope,
  type ScopeGrant,
} from '@taxon/shared';
import { describe, expect, it } from 'vitest';
import { RequestContext } from '../context/request-context.js';
import { RequirePermission, type ResourceResolver } from './permission.decorators.js';
import { PermissionGuard } from './permission.guard.js';
import type { AuthenticatedRequest } from './request-auth.js';

const u1 = 'unidade-1' as LabUnitId;
const u2 = 'unidade-2' as LabUnitId;
const c1 = 'clinica-1' as ClinicId;
const c2 = 'clinica-2' as ClinicId;
const b1 = 'filial-1' as ClinicBranchId;
const b2 = 'filial-2' as ClinicBranchId;

const EXIGIDA = 'order.read' satisfies PermissionCode;

const perfil = (scope: ScopeGrant, permissions: readonly PermissionCode[] = [EXIGIDA]) =>
  ({
    profileId: `perfil-${scope.type}` as ProfileId,
    profileName: scope.type,
    permissions,
    scope,
  }) satisfies ProfileGrant;

interface Caso {
  readonly caso: string;
  readonly grants: readonly ProfileGrant[];
  readonly resource: ResourceScope;
}

/** Tabela única: o front (`can`) e o back (guard) precisam concordar em todas as linhas. */
const CASOS: readonly Caso[] = [
  { caso: 'sem perfis', grants: [], resource: {} },
  { caso: 'TENANT em recurso de nível tenant', grants: [perfil({ type: 'TENANT' })], resource: {} },
  {
    caso: 'TENANT em recurso de unidade',
    grants: [perfil({ type: 'TENANT' })],
    resource: { labUnitIds: [u1] },
  },
  {
    caso: 'perfil sem a permissão',
    grants: [perfil({ type: 'TENANT' }, ['catalog.manage'])],
    resource: {},
  },
  {
    caso: 'LAB_UNIT na própria unidade',
    grants: [perfil({ type: 'LAB_UNIT', labUnitId: u1 })],
    resource: { labUnitIds: [u1] },
  },
  {
    caso: 'LAB_UNIT em outra unidade',
    grants: [perfil({ type: 'LAB_UNIT', labUnitId: u1 })],
    resource: { labUnitIds: [u2] },
  },
  {
    caso: 'LAB_UNIT em recurso de nível tenant',
    grants: [perfil({ type: 'LAB_UNIT', labUnitId: u1 })],
    resource: {},
  },
  {
    caso: 'LAB_UNIT em recurso de duas unidades (transferência)',
    grants: [perfil({ type: 'LAB_UNIT', labUnitId: u1 })],
    resource: { labUnitIds: [u2, u1] },
  },
  {
    caso: 'perfis acumulados: a permissão vem do perfil da outra unidade',
    grants: [
      perfil({ type: 'LAB_UNIT', labUnitId: u1 }, ['catalog.manage']),
      perfil({ type: 'LAB_UNIT', labUnitId: u2 }),
    ],
    resource: { labUnitIds: [u2] },
  },
  {
    caso: 'permissão e escopo em perfis diferentes não se combinam',
    grants: [
      perfil({ type: 'LAB_UNIT', labUnitId: u1 }),
      perfil({ type: 'LAB_UNIT', labUnitId: u2 }, ['catalog.manage']),
    ],
    resource: { labUnitIds: [u2] },
  },
  {
    caso: 'CLINIC em filial da própria clínica',
    grants: [perfil({ type: 'CLINIC', clinicId: c1 })],
    resource: { clinicId: c1, clinicBranchId: b1 },
  },
  {
    caso: 'CLINIC em outra clínica',
    grants: [perfil({ type: 'CLINIC', clinicId: c1 })],
    resource: { clinicId: c2 },
  },
  {
    caso: 'CLINIC_BRANCH na própria filial',
    grants: [perfil({ type: 'CLINIC_BRANCH', clinicBranchId: b1 })],
    resource: { clinicId: c1, clinicBranchId: b1 },
  },
  {
    caso: 'CLINIC_BRANCH em outra filial da mesma clínica',
    grants: [perfil({ type: 'CLINIC_BRANCH', clinicBranchId: b1 })],
    resource: { clinicId: c1, clinicBranchId: b2 },
  },
  {
    caso: 'CLINIC_BRANCH em recurso só da clínica',
    grants: [perfil({ type: 'CLINIC_BRANCH', clinicBranchId: b1 })],
    resource: { clinicId: c1 },
  },
];

/** Só identifica o resolver na metadata; o ModuleRef de teste devolve o recurso do caso. */
class ResolverDoCaso implements ResourceResolver {
  resolve(): Promise<ResourceScope> {
    return Promise.reject(new Error('substituído no teste'));
  }
}

class Rotas {
  @RequirePermission(EXIGIDA, ResolverDoCaso)
  rota(): string {
    return 'ok';
  }
}

async function guardPermite({ grants, resource }: Caso): Promise<boolean> {
  const resolver: ResourceResolver = { resolve: () => Promise.resolve(resource) };
  const moduleRef = { get: () => resolver } as unknown as ModuleRef;
  const request = { auth: { grants } } as unknown as AuthenticatedRequest;
  // O Reflector só lê a metadata da função; ela nunca é chamada.
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const contexto = new ExecutionContextHost([request], Rotas, Rotas.prototype.rota);
  try {
    return await new PermissionGuard(new Reflector(), moduleRef, new RequestContext()).canActivate(
      contexto,
    );
  } catch (erro) {
    if (erro instanceof ForbiddenException) {
      return false;
    }
    throw erro;
  }
}

describe('[RN-PRM-08] can() do shared e o guard do back decidem igual', () => {
  it('a tabela cobre casos permitidos e negados', () => {
    const decisoes = new Set(CASOS.map((c) => can(c.grants, EXIGIDA, c.resource)));

    expect(decisoes).toEqual(new Set([true, false]));
  });

  it.each(CASOS)('$caso', async (c) => {
    expect(await guardPermite(c)).toBe(can(c.grants, EXIGIDA, c.resource));
  });
});
