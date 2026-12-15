import type { PermissionAudience, PermissionCode } from './catalog.js';

/**
 * Perfis-modelo (PLANEJAMENTO §6.4). Clonados para cada tenant no onboarding e
 * editáveis depois; a `key` fica gravada em `access_profiles.template_key`.
 */
interface ProfileTemplate {
  readonly key: string;
  readonly name: string;
  readonly audience: PermissionAudience;
  readonly permissions: readonly PermissionCode[];
}

const ANALISTA = [
  'patient.read',
  'order.read',
  'sample.reject',
  'result.enter',
  'result.submit',
  'result.review',
] as const satisfies readonly PermissionCode[];

export const PROFILE_TEMPLATES = [
  {
    key: 'TECNICO',
    name: 'Técnico',
    audience: 'LAB',
    permissions: [
      'patient.read',
      'order.read',
      'order.validate',
      'sample.receive',
      'sample.transfer',
      'sample.reject',
      'result.enter',
    ],
  },
  { key: 'ANALISTA', name: 'Analista', audience: 'LAB', permissions: ANALISTA },
  {
    key: 'RT',
    name: 'RT',
    audience: 'LAB',
    permissions: [
      ...ANALISTA,
      'report.sign',
      'report.amend',
      'report.read',
      'critical.acknowledge',
      'reference_range.manage',
      'audit.read',
    ],
  },
  {
    key: 'GERENTE',
    name: 'Gerente',
    audience: 'LAB',
    permissions: [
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
  },
  {
    key: 'VETERINARIO',
    name: 'Veterinário',
    audience: 'CLINIC',
    permissions: [
      'clinic.patient.read',
      'clinic.patient.write',
      'clinic.order.create',
      'clinic.order.read',
      'clinic.order.cancel',
      'clinic.report.read',
    ],
  },
  {
    key: 'ASSISTENTE',
    name: 'Assistente',
    audience: 'CLINIC',
    permissions: [
      'clinic.patient.read',
      'clinic.patient.write',
      'clinic.order.create',
      'clinic.order.read',
      'clinic.report.read',
    ],
  },
] as const satisfies readonly ProfileTemplate[];

export type ProfileTemplateKey = (typeof PROFILE_TEMPLATES)[number]['key'];

export function findProfileTemplate(key: ProfileTemplateKey): ProfileTemplate {
  const template = PROFILE_TEMPLATES.find((t) => t.key === key);
  if (!template) {
    throw new Error(`Perfil-modelo desconhecido: ${key}`);
  }
  return template;
}
