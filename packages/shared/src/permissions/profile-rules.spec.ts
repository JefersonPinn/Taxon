import { describe, expect, it } from 'vitest';
import { SCOPE_TYPES } from '../domain/enums.js';
import { PERMISSIONS } from './catalog.js';
import { audienceMismatches, scopeAllowedForAudience } from './profile-rules.js';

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
