import { describe, expect, it } from 'vitest';
import { SCOPE_TYPES } from '../domain/enums.js';
import type { LabUnitId, ProfileId } from '../domain/ids.js';
import type { ProfileGrant, ScopeGrant } from './authorize.js';
import { PERMISSIONS, type PermissionCode } from './catalog.js';
import { audienceMismatches, scopeAllowedForAudience, ungrantable } from './profile-rules.js';

describe('[RN-PRM-05] audiência de perfil (PLANEJAMENTO §6.2)', () => {
  it('perfil CLINIC não aceita permissão LAB', () => {
    expect(audienceMismatches('CLINIC', ['clinic.order.read', 'order.read'])).toEqual([
      'order.read',
    ]);
  });

  it('perfil LAB não aceita permissão CLINIC', () => {
    expect(audienceMismatches('LAB', ['order.read', 'clinic.report.read'])).toEqual([
      'clinic.report.read',
    ]);
  });

  it('aceita todas as permissões da própria audiência', () => {
    const lab = PERMISSIONS.filter((p) => p.audience === 'LAB').map((p) => p.code);

    expect(audienceMismatches('LAB', lab)).toEqual([]);
  });

  it.each([
    ['LAB', 'TENANT', true],
    ['LAB', 'LAB_UNIT', true],
    ['LAB', 'CLINIC', false],
    ['LAB', 'CLINIC_BRANCH', false],
    ['CLINIC', 'TENANT', false],
    ['CLINIC', 'LAB_UNIT', false],
    ['CLINIC', 'CLINIC', true],
    ['CLINIC', 'CLINIC_BRANCH', true],
  ] as const)('perfil %s com escopo %s → %s', (audience, scope, esperado) => {
    expect(scopeAllowedForAudience(audience, scope)).toBe(esperado);
  });

  it('a tabela acima cobre todos os tipos de escopo', () => {
    expect(SCOPE_TYPES).toEqual(['TENANT', 'LAB_UNIT', 'CLINIC', 'CLINIC_BRANCH']);
  });
});

describe('[RN-PRM-11] só concede o que já tem', () => {
  const perfil = (permissions: readonly PermissionCode[], scope: ScopeGrant): ProfileGrant => ({
    profileId: 'p' as ProfileId,
    profileName: 'P',
    permissions,
    scope,
  });
  const TENANT: ScopeGrant = { type: 'TENANT' };
  const UNIDADE: ScopeGrant = { type: 'LAB_UNIT', labUnitId: 'u' as LabUnitId };

  it('permissão LAB que quem concede tem com escopo TENANT pode ser concedida', () => {
    expect(ungrantable([perfil(['order.read', 'user.manage'], TENANT)], ['order.read'])).toEqual(
      [],
    );
  });

  it('permissão LAB que quem concede não tem é recusada', () => {
    expect(ungrantable([perfil(['user.manage'], TENANT)], ['order.read', 'report.sign'])).toEqual([
      'order.read',
      'report.sign',
    ]);
  });

  it('ter a permissão só no escopo de uma unidade não basta', () => {
    expect(ungrantable([perfil(['order.read'], UNIDADE)], ['order.read'])).toEqual(['order.read']);
  });

  it('soma as permissões de todos os perfis com escopo TENANT', () => {
    const perfis = [perfil(['order.read'], TENANT), perfil(['report.read'], TENANT)];

    expect(ungrantable(perfis, ['order.read', 'report.read'])).toEqual([]);
  });

  it('permissão CLINIC pode ser concedida por quem tem clinic.manage com escopo TENANT', () => {
    expect(
      ungrantable([perfil(['clinic.manage'], TENANT)], ['clinic.order.read', 'clinic.report.read']),
    ).toEqual([]);
  });

  it('permissão CLINIC é recusada sem clinic.manage com escopo TENANT', () => {
    expect(
      ungrantable(
        [perfil(['clinic.manage'], UNIDADE), perfil(['user.manage'], TENANT)],
        ['clinic.order.read'],
      ),
    ).toEqual(['clinic.order.read']);
  });

  it('sem nenhum perfil, nada pode ser concedido', () => {
    expect(ungrantable([], ['order.read'])).toEqual(['order.read']);
  });
});
