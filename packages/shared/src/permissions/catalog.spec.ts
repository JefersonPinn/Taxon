import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  PERMISSIONS,
  PERMISSION_CODES,
  SUPPORT_PERMISSIONS,
  findPermission,
  type PermissionCode,
} from './catalog.js';

const LAB = [
  'tenant.settings.manage',
  'lab_unit.manage',
  'user.manage',
  'profile.manage',
  'credential.verify',
  'clinic.manage',
  'catalog.manage',
  'reference_range.manage',
  'price_table.manage',
  'patient.read',
  'patient.write',
  'order.read',
  'order.create',
  'order.validate',
  'order.cancel',
  'sample.receive',
  'sample.transfer',
  'sample.reject',
  'result.enter',
  'result.submit',
  'result.review',
  'report.sign',
  'report.amend',
  'report.read',
  'critical.acknowledge',
  'billing.read',
  'billing.manage',
  'audit.read',
  'support.grant',
];

const CLINIC = [
  'clinic.patient.read',
  'clinic.patient.write',
  'clinic.order.create',
  'clinic.order.read',
  'clinic.order.cancel',
  'clinic.report.read',
  'clinic.billing.read',
];

describe('catálogo de permissões (PLANEJAMENTO §6.3)', () => {
  it('contém exatamente as permissões de laboratório especificadas', () => {
    const lab = PERMISSIONS.filter((p) => p.audience === 'LAB').map((p) => p.code);
    expect(new Set(lab)).toEqual(new Set(LAB));
  });

  it('contém exatamente as permissões de clínica especificadas', () => {
    const clinica = PERMISSIONS.filter((p) => p.audience === 'CLINIC').map((p) => p.code);
    expect(new Set(clinica)).toEqual(new Set(CLINIC));
  });

  it('não repete códigos', () => {
    expect(new Set(PERMISSION_CODES).size).toBe(PERMISSION_CODES.length);
  });

  it('usa o formato recurso.acao em minúsculas', () => {
    for (const code of PERMISSION_CODES) {
      expect(code).toMatch(/^[a-z_]+(\.[a-z_]+)+$/);
    }
  });

  it('tem descrição em todas as permissões', () => {
    for (const p of PERMISSIONS) {
      expect(p.description.trim().length).toBeGreaterThan(0);
    }
  });

  it('[RN-PRM-07] exige credencial profissional e MFA para assinar e retificar laudo', () => {
    for (const code of ['report.sign', 'report.amend'] as const) {
      expect(findPermission(code)).toMatchObject({ requiresCredential: true, requiresMfa: true });
    }
  });

  it('[RN-BIL-08] exige MFA para gerir faturamento, sem exigir credencial', () => {
    expect(findPermission('billing.manage')).toMatchObject({
      requiresMfa: true,
      requiresCredential: false,
    });
  });

  it('[RN-IDN-05] exige reautenticação recente (step-up) só para assinar e retificar laudo', () => {
    const comStepUp = PERMISSIONS.filter((p) => p.requiresStepUp).map((p) => p.code);
    expect(comStepUp.sort()).toEqual(['report.amend', 'report.sign']);
  });

  it('[RN-IDN-06] suporte da plataforma recebe só as leituras do laboratório', () => {
    expect([...SUPPORT_PERMISSIONS].sort()).toEqual([
      'audit.read',
      'billing.read',
      'order.read',
      'patient.read',
      'report.read',
    ]);
  });

  it('não exige credencial em nenhuma outra permissão', () => {
    const comCredencial = PERMISSIONS.filter((p) => p.requiresCredential).map((p) => p.code);
    expect(comCredencial.sort()).toEqual(['report.amend', 'report.sign']);
  });
});

describe('findPermission', () => {
  it('lança erro para código fora do catálogo', () => {
    expect(() =>
      findPermission('inexistente.acao' as Parameters<typeof findPermission>[0]),
    ).toThrow('Permissão desconhecida: inexistente.acao');
  });
});

describe('tipagem do catálogo', () => {
  it('PermissionCode é a união literal dos códigos, não string', () => {
    expectTypeOf<PermissionCode>().toEqualTypeOf<(typeof PERMISSION_CODES)[number]>();
    expectTypeOf<'report.sign'>().toExtend<PermissionCode>();
    expectTypeOf<'qualquer.coisa'>().not.toExtend<PermissionCode>();
  });
});
