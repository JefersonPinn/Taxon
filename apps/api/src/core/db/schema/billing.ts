import { sql } from 'drizzle-orm';
import { BILLING_BATCH_STATUSES } from '@taxon/shared';
import {
  bigint,
  check,
  date,
  foreignKey,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, inList, tenantIsolation, updatedAt } from './_shared.js';
import { tenantColumn } from './_tenant.js';
import { examOrderItems } from './operations.js';
import { clinicBranches, clinics } from './organization.js';
import { users } from './platform.js';

/**
 * Faturamento (PLANEJAMENTO §7.8 e §12). Lote fechado é imutável (trigger na migration
 * manual); um item de pedido entra em no máximo um lote (RN-BIL-03).
 */

export const billingBatches = pgTable(
  'billing_batches',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    batchNumber: bigint({ mode: 'number' }).notNull(),
    clinicId: uuid().notNull(),
    clinicBranchId: uuid(),
    periodStart: date().notNull(),
    periodEnd: date().notNull(),
    status: text().notNull().default('DRAFT'),
    billedPartySnapshot: jsonb(),
    subtotal: numeric({ precision: 12, scale: 2 }).notNull().default('0'),
    adjustmentsTotal: numeric({ precision: 12, scale: 2 }).notNull().default('0'),
    total: numeric({ precision: 12, scale: 2 }).notNull().default('0'),
    closedBy: uuid().references(() => users.id),
    closedAt: timestamp({ withTimezone: true }),
    voidReason: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('billing_batches_number_uq').on(t.tenantId, t.batchNumber),
    foreignKey({
      name: 'billing_batches_clinic_fk',
      columns: [t.tenantId, t.clinicId],
      foreignColumns: [clinics.tenantId, clinics.id],
    }),
    foreignKey({
      name: 'billing_batches_branch_fk',
      columns: [t.tenantId, t.clinicId, t.clinicBranchId],
      foreignColumns: [clinicBranches.tenantId, clinicBranches.clinicId, clinicBranches.id],
    }),
    check('billing_batches_status_ck', inList(t.status, BILLING_BATCH_STATUSES)),
    check('billing_batches_period_ck', sql`${t.periodEnd} >= ${t.periodStart}`),
    check(
      'billing_batches_closed_ck',
      sql`${t.status} <> 'CLOSED' OR (${t.closedBy} IS NOT NULL AND ${t.closedAt} IS NOT NULL AND ${t.billedPartySnapshot} IS NOT NULL)`,
    ),
    check(
      'billing_batches_void_ck',
      sql`${t.status} <> 'VOID' OR length(trim(coalesce(${t.voidReason}, ''))) > 0`,
    ),
    tenantIsolation(),
  ],
);

export const billingBatchItems = pgTable(
  'billing_batch_items',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    batchId: uuid().notNull(),
    examOrderItemId: uuid().notNull(),
    amountSnapshot: numeric({ precision: 12, scale: 2 }).notNull(),
    descriptionSnapshot: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('billing_batch_items_one_batch_per_item').on(t.tenantId, t.examOrderItemId),
    foreignKey({
      name: 'billing_batch_items_batch_fk',
      columns: [t.tenantId, t.batchId],
      foreignColumns: [billingBatches.tenantId, billingBatches.id],
    }),
    foreignKey({
      name: 'billing_batch_items_item_fk',
      columns: [t.tenantId, t.examOrderItemId],
      foreignColumns: [examOrderItems.tenantId, examOrderItems.id],
    }),
    tenantIsolation(),
  ],
);

export const billingAdjustments = pgTable(
  'billing_adjustments',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    clinicId: uuid().notNull(),
    clinicBranchId: uuid(),
    examOrderItemId: uuid(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    reason: text().notNull(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    appliedBatchId: uuid(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: 'billing_adjustments_clinic_fk',
      columns: [t.tenantId, t.clinicId],
      foreignColumns: [clinics.tenantId, clinics.id],
    }),
    foreignKey({
      name: 'billing_adjustments_branch_fk',
      columns: [t.tenantId, t.clinicId, t.clinicBranchId],
      foreignColumns: [clinicBranches.tenantId, clinicBranches.clinicId, clinicBranches.id],
    }),
    foreignKey({
      name: 'billing_adjustments_item_fk',
      columns: [t.tenantId, t.examOrderItemId],
      foreignColumns: [examOrderItems.tenantId, examOrderItems.id],
    }),
    foreignKey({
      name: 'billing_adjustments_batch_fk',
      columns: [t.tenantId, t.appliedBatchId],
      foreignColumns: [billingBatches.tenantId, billingBatches.id],
    }),
    check('billing_adjustments_amount_ck', sql`${t.amount} <> 0`),
    check('billing_adjustments_reason_ck', sql`length(trim(${t.reason})) > 0`),
    tenantIsolation(),
  ],
);
