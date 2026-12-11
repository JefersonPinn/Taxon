import { ACCESS_LOG_ACTIONS } from '@taxon/shared';
import {
  bigint,
  char,
  check,
  foreignKey,
  inet,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { inList, tenantIsolation } from './_shared.js';
import { tenantColumn } from './_tenant.js';
import { memberships } from './organization.js';
import { users } from './platform.js';

/**
 * Auditoria ALCOA++ (PLANEJAMENTO §7.9 e §13). `seq`, `prev_hash`, `row_hash` e
 * `occurred_at` são preenchidos por trigger no banco (encadeamento por tenant); o valor
 * enviado pela aplicação é ignorado.
 */

export const auditLogs = pgTable(
  'audit_logs',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    seq: bigint({ mode: 'number' }).notNull(),
    entityName: text().notNull(),
    entityId: uuid(),
    action: text().notNull(),
    actorUserId: uuid().references(() => users.id),
    actorMembershipId: uuid(),
    permissionUsed: text(),
    grantingProfiles: jsonb().notNull().default([]),
    scopeUsed: jsonb(),
    credentialSnapshot: jsonb(),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    reason: text(),
    oldData: jsonb(),
    newData: jsonb(),
    requestId: text(),
    ip: inet(),
    userAgent: text(),
    prevHash: char({ length: 64 }).notNull(),
    rowHash: char({ length: 64 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('audit_logs_seq_uq').on(t.tenantId, t.seq),
    foreignKey({
      name: 'audit_logs_membership_fk',
      columns: [t.tenantId, t.actorMembershipId],
      foreignColumns: [memberships.tenantId, memberships.id],
    }),
    tenantIsolation(),
  ],
);

export const accessLogs = pgTable(
  'access_logs',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    actorUserId: uuid().references(() => users.id),
    resourceType: text().notNull(),
    resourceId: uuid().notNull(),
    action: text().notNull(),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    ip: inet(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    check('access_logs_action_ck', inList(t.action, ACCESS_LOG_ACTIONS)),
    tenantIsolation(),
  ],
);
