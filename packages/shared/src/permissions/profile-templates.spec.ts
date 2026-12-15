import { describe, expect, it } from 'vitest';
import { findPermission } from './catalog.js';
import {
  PROFILE_TEMPLATES,
  findProfileTemplate,
  type ProfileTemplateKey,
} from './profile-templates.js';

const ANALISTA = [
  'patient.read',
  'order.read',
  'sample.reject',
  'result.enter',
  'result.submit',
  'result.review',
];

const ESPERADO: Record<string, readonly string[]> = {
  TECNICO: [
    'patient.read',
    'order.read',
    'order.validate',
    'sample.receive',
    'sample.transfer',
    'sample.reject',
    'result.enter',
  ],
  ANALISTA,
  RT: [
    ...ANALISTA,
    'report.sign',
    'report.amend',
    'report.read',
    'critical.acknowledge',
    'reference_range.manage',
    'audit.read',
  ],
  GERENTE: [
    'tenant.settings.manage',
    'lab_unit.manage',
    'user.manage',
    'profile.manage',
    'credential.verify',
    'clinic.manage',
    'catalog.manage',
    'price_table.manage',
    'order.read',
    'order.create',
    'order.validate',
    'order.cancel',
    'patient.read',
    'patient.write',
    'report.read',
    'billing.read',
    'billing.manage',
    'audit.read',
    'support.grant',
  ],
  VETERINARIO: [
    'clinic.patient.read',
    'clinic.patient.write',
    'clinic.order.create',
    'clinic.order.read',
    'clinic.order.cancel',
    'clinic.report.read',
  ],
  ASSISTENTE: [
    'clinic.patient.read',
    'clinic.patient.write',
    'clinic.order.create',
    'clinic.order.read',
    'clinic.report.read',
  ],
};

describe('[RN-PRM-10] perfis-modelo (PLANEJAMENTO §6.4)', () => {
  it('existem exatamente os seis perfis-modelo, com chaves e nomes únicos', () => {
    expect(PROFILE_TEMPLATES.map((t) => t.key)).toEqual(Object.keys(ESPERADO));
    expect(new Set(PROFILE_TEMPLATES.map((t) => t.name)).size).toBe(PROFILE_TEMPLATES.length);
  });

  it.each(Object.entries(ESPERADO))('%s concede exatamente as permissões do §6.4', (key, perms) => {
    const template = PROFILE_TEMPLATES.find((t) => t.key === key);

    expect([...(template?.permissions ?? [])].sort()).toEqual([...perms].sort());
  });

  it('não repete permissão dentro de um perfil', () => {
    for (const template of PROFILE_TEMPLATES) {
      expect(new Set(template.permissions).size).toBe(template.permissions.length);
    }
  });

  it('só concede permissões da mesma audiência do perfil', () => {
    for (const template of PROFILE_TEMPLATES) {
      for (const code of template.permissions) {
        expect(findPermission(code).audience).toBe(template.audience);
      }
    }
  });

  it('findProfileTemplate devolve o perfil pela chave', () => {
    expect(findProfileTemplate('RT').name).toBe('RT');
  });

  it('findProfileTemplate recusa chave desconhecida (ex.: vinda do banco)', () => {
    expect(() => findProfileTemplate('INEXISTENTE' as ProfileTemplateKey)).toThrow(/INEXISTENTE/);
  });
});
