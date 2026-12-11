import { sql } from 'drizzle-orm';
import { CONSENT_ACTIONS, NOTIFICATION_CHANNELS, NOTIFICATION_STATUSES } from '@taxon/shared';
import {
  char,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, inList, tenantIsolation, updatedAt } from './_shared.js';
import { tenantColumn } from './_tenant.js';
import { users } from './platform.js';

/** Outbox de eventos e notificações (PLANEJAMENTO §7.7 e §11). */

export const domainEvents = pgTable(
  'domain_events',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    type: text().notNull(),
    aggregate: text().notNull(),
    aggregateId: uuid().notNull(),
    payload: jsonb().notNull(),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    dispatchedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    index('domain_events_pending_idx')
      .on(t.occurredAt)
      .where(sql`${t.dispatchedAt} IS NULL`),
    tenantIsolation(),
  ],
);

export const notificationLogs = pgTable(
  'notification_logs',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    eventId: uuid().notNull(),
    channel: text().notNull(),
    recipientRef: text().notNull(),
    template: text().notNull(),
    status: text().notNull().default('PENDING'),
    attempts: integer().notNull().default(0),
    lastError: text(),
    providerMessageId: text(),
    sentAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    // Idempotência por (evento, canal, destinatário) — RN-NOT-03.
    unique('notification_logs_idempotency_uq').on(t.tenantId, t.eventId, t.channel, t.recipientRef),
    foreignKey({
      name: 'notification_logs_event_fk',
      columns: [t.tenantId, t.eventId],
      foreignColumns: [domainEvents.tenantId, domainEvents.id],
    }),
    check('notification_logs_channel_ck', inList(t.channel, NOTIFICATION_CHANNELS)),
    check('notification_logs_status_ck', inList(t.status, NOTIFICATION_STATUSES)),
    check('notification_logs_attempts_ck', sql`${t.attempts} >= 0`),
    tenantIsolation(),
  ],
);

export const inAppNotifications = pgTable(
  'in_app_notifications',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    title: text().notNull(),
    body: text().notNull(),
    link: text(),
    readAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    index('in_app_notifications_unread_idx')
      .on(t.tenantId, t.userId)
      .where(sql`${t.readAt} IS NULL`),
    tenantIsolation(),
  ],
);

export const notificationSettings = pgTable(
  'notification_settings',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    scopeType: text().notNull(),
    scopeId: uuid(),
    eventType: text().notNull(),
    channels: text().array().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    check(
      'notification_settings_scope_type_ck',
      inList(t.scopeType, ['TENANT', 'CLINIC', 'CLINIC_BRANCH', 'USER']),
    ),
    check(
      'notification_settings_scope_id_ck',
      sql`(${t.scopeType} = 'TENANT') = (${t.scopeId} IS NULL)`,
    ),
    check(
      'notification_settings_channels_ck',
      sql`${t.channels} <@ ARRAY[${sql.raw(NOTIFICATION_CHANNELS.map((c) => `'${c}'`).join(', '))}]::text[]`,
    ),
    tenantIsolation(),
  ],
);

export const contactConsents = pgTable(
  'contact_consents',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    contactType: text().notNull(),
    contactValueHash: char({ length: 64 }).notNull(),
    channel: text().notNull(),
    action: text().notNull(),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    actorUserId: uuid().references(() => users.id),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    check('contact_consents_channel_ck', inList(t.channel, NOTIFICATION_CHANNELS)),
    check('contact_consents_action_ck', inList(t.action, CONSENT_ACTIONS)),
    check('contact_consents_hash_ck', sql`${t.contactValueHash} ~ '^[0-9a-f]{64}$'`),
    tenantIsolation(),
  ],
);
