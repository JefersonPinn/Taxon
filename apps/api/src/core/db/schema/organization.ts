import { sql } from 'drizzle-orm';
import {
  BILLING_MODES,
  CREDENTIAL_STATUSES,
  HEADER_MODES,
  MEMBER_TYPES,
  PERMISSION_AUDIENCES,
  RECORD_STATUSES,
  SCOPE_TYPES,
} from '@taxon/shared';
import {
  bigint,
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { citext, createdAt, inList, tenantIsolation, updatedAt } from './_shared.js';
import { tenantColumn } from './_tenant.js';
import { priceTables } from './catalog.js';
import { permissions, users } from './platform.js';

/** Organização, acesso e arquivos (PLANEJAMENTO §7.2). */

export const supportAccessGrants = pgTable(
  'support_access_grants',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    grantedBy: uuid()
      .notNull()
      .references(() => users.id),
    platformAdminUserId: uuid()
      .notNull()
      .references(() => users.id),
    reason: text().notNull(),
    startsAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    check('support_access_grants_period_ck', sql`${t.expiresAt} > ${t.startsAt}`),
    tenantIsolation(),
  ],
);

export const files = pgTable(
  'files',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    objectKey: text().notNull(),
    sha256: char({ length: 64 }).notNull(),
    mime: text().notNull(),
    sizeBytes: bigint({ mode: 'number' }).notNull(),
    purpose: text().notNull(),
    uploadedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('files_object_key_uq').on(t.tenantId, t.objectKey),
    check('files_sha256_ck', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check('files_size_ck', sql`${t.sizeBytes} > 0`),
    tenantIsolation(),
  ],
);

export const memberships = pgTable(
  'memberships',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    memberType: text().notNull(),
    status: text().notNull().default('ATIVO'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('memberships_user_uq').on(t.tenantId, t.userId),
    check('memberships_member_type_ck', inList(t.memberType, MEMBER_TYPES)),
    check('memberships_status_ck', inList(t.status, RECORD_STATUSES)),
    tenantIsolation(),
  ],
);

/**
 * Convites de usuário (PLANEJAMENTO §6.1). O token só existe como hash, único na plataforma,
 * porque o aceite chega sem tenant no contexto. Validade e status vêm do relógio do banco.
 */
export const userInvitations = pgTable(
  'user_invitations',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    email: citext().notNull(),
    memberType: text().notNull(),
    profiles: jsonb().notNull().default([]),
    tokenHash: char({ length: 64 }).notNull().unique('user_invitations_token_uq'),
    invitedBy: uuid()
      .notNull()
      .references(() => users.id),
    expiresAt: timestamp({ withTimezone: true })
      .notNull()
      .default(sql`now() + interval '7 days'`),
    acceptedAt: timestamp({ withTimezone: true }),
    acceptedBy: uuid().references(() => users.id),
    revokedAt: timestamp({ withTimezone: true }),
    revokedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    index('user_invitations_email_idx').on(t.tenantId, t.email),
    check('user_invitations_member_type_ck', inList(t.memberType, MEMBER_TYPES)),
    check('user_invitations_token_hash_ck', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'user_invitations_outcome_ck',
      sql`(${t.acceptedAt} IS NULL OR ${t.revokedAt} IS NULL)
      AND (${t.acceptedAt} IS NULL) = (${t.acceptedBy} IS NULL)`,
    ),
    tenantIsolation(),
  ],
);

export const labUnits = pgTable(
  'lab_units',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    cnpj: text(),
    crmvRegistration: text(),
    address: jsonb().notNull().default({}),
    phone: text(),
    logoFileId: uuid(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('lab_units_code_uq').on(t.tenantId, t.code),
    foreignKey({
      name: 'lab_units_logo_fk',
      columns: [t.tenantId, t.logoFileId],
      foreignColumns: [files.tenantId, files.id],
    }),
    tenantIsolation(),
  ],
);

export const accessProfiles = pgTable(
  'access_profiles',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    name: text().notNull(),
    audience: text().notNull(),
    templateKey: text(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('access_profiles_name_uq').on(t.tenantId, t.name),
    check('access_profiles_audience_ck', inList(t.audience, PERMISSION_AUDIENCES)),
    tenantIsolation(),
  ],
);

export const accessProfilePermissions = pgTable(
  'access_profile_permissions',
  {
    tenantId: tenantColumn(),
    profileId: uuid().notNull(),
    permissionCode: text()
      .notNull()
      .references(() => permissions.code),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.profileId, t.permissionCode] }),
    foreignKey({
      name: 'access_profile_permissions_profile_fk',
      columns: [t.tenantId, t.profileId],
      foreignColumns: [accessProfiles.tenantId, accessProfiles.id],
    }),
    tenantIsolation(),
  ],
);

export const clinics = pgTable(
  'clinics',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    legalName: text().notNull(),
    tradeName: text().notNull(),
    cnpj: text(),
    billingMode: text().notNull().default('CONSOLIDATED'),
    defaultHeaderMode: text().notNull().default('LAB_DEFAULT'),
    logoFileId: uuid(),
    priceTableId: uuid(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    check('clinics_billing_mode_ck', inList(t.billingMode, BILLING_MODES)),
    check('clinics_header_mode_ck', inList(t.defaultHeaderMode, HEADER_MODES)),
    foreignKey({
      name: 'clinics_logo_fk',
      columns: [t.tenantId, t.logoFileId],
      foreignColumns: [files.tenantId, files.id],
    }),
    foreignKey({
      name: 'clinics_price_table_fk',
      columns: [t.tenantId, t.priceTableId],
      foreignColumns: [priceTables.tenantId, priceTables.id],
    }),
    tenantIsolation(),
  ],
);

export const clinicBranches = pgTable(
  'clinic_branches',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    clinicId: uuid().notNull(),
    name: text().notNull(),
    cnpj: text(),
    address: jsonb().notNull().default({}),
    phone: text(),
    email: text(),
    logoFileId: uuid(),
    headerMode: text(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    // Alvo das FKs (tenant, clínica, filial): garante que a filial pertence à clínica.
    unique('clinic_branches_clinic_uq').on(t.tenantId, t.clinicId, t.id),
    foreignKey({
      name: 'clinic_branches_clinic_fk',
      columns: [t.tenantId, t.clinicId],
      foreignColumns: [clinics.tenantId, clinics.id],
    }),
    foreignKey({
      name: 'clinic_branches_logo_fk',
      columns: [t.tenantId, t.logoFileId],
      foreignColumns: [files.tenantId, files.id],
    }),
    check(
      'clinic_branches_header_mode_ck',
      sql`${t.headerMode} IS NULL OR ${inList(t.headerMode, HEADER_MODES)}`,
    ),
    tenantIsolation(),
  ],
);

export const membershipProfiles = pgTable(
  'membership_profiles',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    membershipId: uuid().notNull(),
    profileId: uuid().notNull(),
    scopeType: text().notNull(),
    labUnitId: uuid(),
    clinicId: uuid(),
    clinicBranchId: uuid(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: 'membership_profiles_membership_fk',
      columns: [t.tenantId, t.membershipId],
      foreignColumns: [memberships.tenantId, memberships.id],
    }),
    foreignKey({
      name: 'membership_profiles_profile_fk',
      columns: [t.tenantId, t.profileId],
      foreignColumns: [accessProfiles.tenantId, accessProfiles.id],
    }),
    foreignKey({
      name: 'membership_profiles_lab_unit_fk',
      columns: [t.tenantId, t.labUnitId],
      foreignColumns: [labUnits.tenantId, labUnits.id],
    }),
    foreignKey({
      name: 'membership_profiles_clinic_fk',
      columns: [t.tenantId, t.clinicId],
      foreignColumns: [clinics.tenantId, clinics.id],
    }),
    foreignKey({
      name: 'membership_profiles_branch_fk',
      columns: [t.tenantId, t.clinicBranchId],
      foreignColumns: [clinicBranches.tenantId, clinicBranches.id],
    }),
    check('membership_profiles_scope_type_ck', inList(t.scopeType, SCOPE_TYPES)),
    // Exatamente a coluna do escopo preenchida (PLANEJAMENTO §6.2).
    check(
      'membership_profiles_scope_ck',
      sql`(${t.scopeType} = 'TENANT'        AND ${t.labUnitId} IS NULL     AND ${t.clinicId} IS NULL     AND ${t.clinicBranchId} IS NULL)
       OR (${t.scopeType} = 'LAB_UNIT'      AND ${t.labUnitId} IS NOT NULL AND ${t.clinicId} IS NULL     AND ${t.clinicBranchId} IS NULL)
       OR (${t.scopeType} = 'CLINIC'        AND ${t.labUnitId} IS NULL     AND ${t.clinicId} IS NOT NULL AND ${t.clinicBranchId} IS NULL)
       OR (${t.scopeType} = 'CLINIC_BRANCH' AND ${t.labUnitId} IS NULL     AND ${t.clinicId} IS NULL     AND ${t.clinicBranchId} IS NOT NULL)`,
    ),
    tenantIsolation(),
  ],
);

export const professionalCredentials = pgTable(
  'professional_credentials',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    council: text().notNull().default('CRMV'),
    uf: char({ length: 2 }).notNull(),
    number: text().notNull(),
    title: text(),
    status: text().notNull().default('PENDENTE'),
    verifiedBy: uuid().references(() => users.id),
    verifiedAt: timestamp({ withTimezone: true }),
    validUntil: date(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('professional_credentials_number_uq').on(t.tenantId, t.council, t.uf, t.number),
    check('professional_credentials_uf_ck', sql`${t.uf} ~ '^[A-Z]{2}$'`),
    check('professional_credentials_status_ck', inList(t.status, CREDENTIAL_STATUSES)),
    check(
      'professional_credentials_verified_ck',
      sql`${t.status} <> 'VERIFICADA' OR (${t.verifiedBy} IS NOT NULL AND ${t.verifiedAt} IS NOT NULL)`,
    ),
    tenantIsolation(),
  ],
);

export const tenantCounters = pgTable(
  'tenant_counters',
  {
    tenantId: tenantColumn(),
    key: text().notNull(),
    value: bigint({ mode: 'number' }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.key] }), tenantIsolation()],
);
