import { can, type PermissionCode, type ProfileGrant } from '@taxon/shared';
import type { LinkProps } from '@tanstack/react-router';
import { appMessages as m } from './messages';

interface NavItem {
  readonly to: NonNullable<LinkProps['to']>;
  readonly label: string;
  /** A permissão que a API exige para listar; sem ela, qualquer sessão consulta. */
  readonly permission?: PermissionCode;
}

interface NavGroup {
  readonly label: string;
  readonly items: readonly NavItem[];
}

const GRUPOS: readonly NavGroup[] = [
  {
    label: m.groups.organization,
    items: [
      { to: '/lab-units', label: m.labUnits, permission: 'lab_unit.manage' },
      { to: '/clinics', label: m.clinics, permission: 'clinic.manage' },
      { to: '/users', label: m.users, permission: 'user.manage' },
      { to: '/invitations', label: m.invitations, permission: 'user.manage' },
      { to: '/profiles', label: m.profiles, permission: 'profile.manage' },
      { to: '/credentials', label: m.credentials, permission: 'credential.verify' },
    ],
  },
  {
    label: m.groups.catalog,
    items: [
      { to: '/species', label: m.species },
      { to: '/sample-types', label: m.sampleTypes },
      { to: '/analytes', label: m.analytes },
      { to: '/exams', label: m.exams },
      { to: '/reference-ranges', label: m.referenceRanges },
    ],
  },
  {
    label: m.groups.commercial,
    items: [{ to: '/price-tables', label: m.priceTables, permission: 'price_table.manage' }],
  },
  {
    label: m.groups.care,
    items: [
      { to: '/tutors', label: m.tutors, permission: 'patient.read' },
      { to: '/patients', label: m.patients, permission: 'patient.read' },
    ],
  },
];

/**
 * Menu visível para a sessão. As rotas do laboratório são de nível tenant, então a regra é a
 * mesma do backend: `can(grants, permissão, {})`. Grupo sem item visível some.
 */
export function visibleNav(grants: readonly ProfileGrant[]): readonly NavGroup[] {
  return GRUPOS.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.permission === undefined || can(grants, i.permission, {})),
  })).filter((g) => g.items.length > 0);
}
