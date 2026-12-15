import { describe, expect, it } from 'vitest';
import type { ClinicBranchId, ClinicId, LabUnitId, ProfileId } from '../domain/ids.js';
import { authorize, can, type ProfileGrant } from './authorize.js';
import { findProfileTemplate, type ProfileTemplateKey } from './profile-templates.js';

const unidade = (id: string) => id as LabUnitId;
const perfil = (id: string) => id as ProfileId;
const clinica = (id: string) => id as ClinicId;
const filialId = (id: string) => id as ClinicBranchId;

const analistaNaUnidadeX: ProfileGrant = {
  profileId: perfil('p-analista'),
  profileName: 'Analista',
  permissions: ['result.enter', 'order.read'],
  scope: { type: 'LAB_UNIT', labUnitId: unidade('X') },
};

const gerenteNoTenant: ProfileGrant = {
  profileId: perfil('p-gerente'),
  profileName: 'Gerente',
  permissions: ['order.read', 'catalog.manage'],
  scope: { type: 'TENANT' },
};

const vetNaFilial = (filial: string): ProfileGrant => ({
  profileId: perfil(`p-vet-${filial}`),
  profileName: 'Veterinário',
  permissions: ['clinic.order.read'],
  scope: { type: 'CLINIC_BRANCH', clinicBranchId: filialId(filial) },
});

const vetNaClinica: ProfileGrant = {
  profileId: perfil('p-vet-c1'),
  profileName: 'Veterinário',
  permissions: ['clinic.order.read'],
  scope: { type: 'CLINIC', clinicId: clinica('C1') },
};

const pedidoDaFilial = (c: string, f: string) => ({
  clinicId: clinica(c),
  clinicBranchId: filialId(f),
});

describe('escopo TENANT e recursos de nível tenant (PLANEJAMENTO §6.2)', () => {
  it('escopo TENANT cobre pedido de qualquer unidade', () => {
    expect(can([gerenteNoTenant], 'order.read', { labUnitIds: [unidade('Y')] })).toBe(true);
  });

  it('escopo TENANT cobre recurso de nível tenant', () => {
    expect(can([gerenteNoTenant], 'catalog.manage', {})).toBe(true);
  });

  it('escopo LAB_UNIT não cobre recurso de nível tenant', () => {
    const catalogoNaUnidade = { ...analistaNaUnidadeX, permissions: ['catalog.manage'] as const };

    expect(can([catalogoNaUnidade], 'catalog.manage', {})).toBe(false);
  });
});

describe('[RN-PRM-04] escopo por clínica e filial', () => {
  it('vet com escopo CLINIC_BRANCH=F1 vê pedidos de F1', () => {
    expect(can([vetNaFilial('F1')], 'clinic.order.read', pedidoDaFilial('C1', 'F1'))).toBe(true);
  });

  it('vet com escopo CLINIC_BRANCH=F1 não vê pedidos de F2', () => {
    expect(can([vetNaFilial('F1')], 'clinic.order.read', pedidoDaFilial('C1', 'F2'))).toBe(false);
  });

  it('vet com escopo CLINIC vê pedidos de todas as filiais da clínica', () => {
    expect(can([vetNaClinica], 'clinic.order.read', pedidoDaFilial('C1', 'F1'))).toBe(true);
    expect(can([vetNaClinica], 'clinic.order.read', pedidoDaFilial('C1', 'F2'))).toBe(true);
  });

  it('vet com escopo CLINIC não vê pedidos de outra clínica', () => {
    expect(can([vetNaClinica], 'clinic.order.read', pedidoDaFilial('C2', 'F9'))).toBe(false);
  });

  it('escopo de clínica não cobre recurso de nível tenant', () => {
    expect(can([vetNaClinica], 'clinic.order.read', {})).toBe(false);
  });
});

describe('[RN-PRM-06] acúmulo de perfis', () => {
  const doModelo = (key: ProfileTemplateKey, scope: ProfileGrant['scope']): ProfileGrant => {
    const t = findProfileTemplate(key);
    return {
      profileId: perfil(`p-${key}`),
      profileName: t.name,
      permissions: t.permissions,
      scope,
    };
  };
  const tecnicoRtGerente = [
    doModelo('TECNICO', { type: 'TENANT' }),
    doModelo('RT', { type: 'TENANT' }),
    doModelo('GERENTE', { type: 'TENANT' }),
  ];
  const pedidoEmX = { labUnitIds: [unidade('X')] };

  it('usuário com Técnico + RT + Gerente executa as permissões de todos', () => {
    expect(can(tecnicoRtGerente, 'sample.receive', pedidoEmX)).toBe(true);
    expect(can(tecnicoRtGerente, 'report.sign', pedidoEmX)).toBe(true);
    expect(can(tecnicoRtGerente, 'billing.manage', pedidoEmX)).toBe(true);
  });

  it('registra todos os perfis que concedem a permissão usada', () => {
    const resultado = authorize(tecnicoRtGerente, 'order.read', pedidoEmX);

    expect(resultado.allowed && resultado.grantingProfiles.map((p) => p.name)).toEqual([
      'Técnico',
      'RT',
      'Gerente',
    ]);
  });

  it('não lista perfil que tem a permissão mas cujo escopo não cobre o recurso', () => {
    const grants = [
      doModelo('ANALISTA', { type: 'LAB_UNIT', labUnitId: unidade('Y') }),
      doModelo('RT', { type: 'LAB_UNIT', labUnitId: unidade('X') }),
    ];

    const resultado = authorize(grants, 'result.enter', pedidoEmX);

    expect(resultado).toEqual({
      allowed: true,
      grantingProfiles: [{ id: 'p-RT', name: 'RT' }],
      scopesUsed: [{ type: 'LAB_UNIT', labUnitId: 'X' }],
    });
  });
});

describe('[RN-PRM-03] escopo por unidade', () => {
  it('perfil com escopo LAB_UNIT=X acessa pedido processado em X', () => {
    expect(can([analistaNaUnidadeX], 'order.read', { labUnitIds: [unidade('X')] })).toBe(true);
  });

  it('perfil com escopo LAB_UNIT=X não acessa pedido processado em Y', () => {
    expect(can([analistaNaUnidadeX], 'order.read', { labUnitIds: [unidade('Y')] })).toBe(false);
  });

  it('basta cobrir uma das unidades informadas pelo resolver', () => {
    const emTransito = { labUnitIds: [unidade('Y'), unidade('X')] };

    expect(can([analistaNaUnidadeX], 'order.read', emTransito)).toBe(true);
  });

  it('não concede permissão que o perfil não tem, mesmo com o escopo coberto', () => {
    expect(can([analistaNaUnidadeX], 'report.sign', { labUnitIds: [unidade('X')] })).toBe(false);
  });

  it('authorize devolve o perfil concedente e o escopo usado', () => {
    expect(authorize([analistaNaUnidadeX], 'order.read', { labUnitIds: [unidade('X')] })).toEqual({
      allowed: true,
      grantingProfiles: [{ id: 'p-analista', name: 'Analista' }],
      scopesUsed: [{ type: 'LAB_UNIT', labUnitId: 'X' }],
    });
  });
});
