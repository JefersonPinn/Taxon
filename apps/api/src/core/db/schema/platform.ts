import { sql } from 'drizzle-orm';
import { PERMISSION_AUDIENCES, RECORD_STATUSES } from '@taxon/shared';
import { boolean, check, inet, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { bytea, citext, createdAt, inList, updatedAt } from './_shared.js';

/** Tabelas globais da plataforma — sem tenant_id (PLANEJAMENTO §7.1). */

export const tenants = pgTable(
  'tenants',
  {
    id: uuid().primaryKey(),
    legalName: text().notNull(),
    tradeName: text().notNull(),
    cnpj: text().notNull().unique('tenants_cnpj_uq'),
    status: text().notNull().default('ATIVO'),
    timezone: text().notNull().default('America/Sao_Paulo'),
    settings: jsonb().notNull().default({}),
    dataKeyEnc: bytea(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('tenants_status_ck', inList(t.status, RECORD_STATUSES)),
    check('tenants_cnpj_ck', sql`${t.cnpj} ~ '^[0-9]{14}$'`),
  ],
);

export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey(),
    email: citext().notNull().unique('users_email_uq'),
    name: text().notNull(),
    passwordHash: text(),
    mfaSecretEnc: bytea(),
    mfaEnabled: boolean().notNull().default(false),
    status: text().notNull().default('ATIVO'),
    lastLoginAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check('users_status_ck', inList(t.status, RECORD_STATUSES))],
);

export const userSessions = pgTable('user_sessions', {
  id: uuid().primaryKey(),
  userId: uuid()
    .notNull()
    .references(() => users.id),
  tenantId: uuid().references(() => tenants.id),
  refreshTokenHash: text().notNull().unique('user_sessions_refresh_token_hash_uq'),
  familyId: uuid().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  revokedAt: timestamp({ withTimezone: true }),
  ip: inet(),
  userAgent: text(),
  createdAt: createdAt(),
});

export const platformAdmins = pgTable(
  'platform_admins',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id),
    level: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [check('platform_admins_level_ck', inList(t.level, ['SUPPORT', 'ADMIN']))],
);

export const permissions = pgTable(
  'permissions',
  {
    code: text().primaryKey(),
    audience: text().notNull(),
    description: text().notNull(),
    requiresMfa: boolean().notNull(),
    requiresCredential: boolean().notNull(),
    // Default só para a migration em base já semeada; o valor real vem do sync do catálogo.
    requiresStepUp: boolean().notNull().default(false),
  },
  (t) => [check('permissions_audience_ck', inList(t.audience, PERMISSION_AUDIENCES))],
);
