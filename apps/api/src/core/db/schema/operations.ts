import { sql } from 'drizzle-orm';
import {
  CUSTODY_EVENT_TYPES,
  HEADER_MODES,
  ORDER_ITEM_STATUSES,
  ORDER_PRIORITIES,
  ORDER_STATUSES,
  PATIENT_SEXES,
  RANGE_STATUSES,
  SAMPLE_REJECTION_REASONS,
  SAMPLE_STATUSES,
} from '@taxon/shared';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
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
import { analytes, exams, priceTableItems, referenceRanges, sampleTypes } from './catalog.js';
import { clinicBranches, labUnits } from './organization.js';
import { patients } from './patients.js';
import { users } from './platform.js';

/** Pedidos, amostras, custódia e resultados (PLANEJAMENTO §7.5). */

export const examOrders = pgTable(
  'exam_orders',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    orderNumber: bigint({ mode: 'number' }).notNull(),
    clinicId: uuid().notNull(),
    clinicBranchId: uuid().notNull(),
    patientId: uuid().notNull(),
    requestingVetUserId: uuid()
      .notNull()
      .references(() => users.id),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    originLabUnitId: uuid().notNull(),
    processingLabUnitId: uuid().notNull(),
    status: text().notNull().default('SOLICITADO'),
    priority: text().notNull().default('ROTINA'),
    clinicalHistory: text(),
    headerModeOverride: text(),
    requisitionToken: text().notNull().unique('exam_orders_requisition_token_uq'),
    validatedBy: uuid().references(() => users.id),
    validatedAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
    cancelledBy: uuid().references(() => users.id),
    cancelledAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('exam_orders_number_uq').on(t.tenantId, t.orderNumber),
    // Filial e paciente precisam ser da clínica do pedido (RN-PAT-01).
    foreignKey({
      name: 'exam_orders_branch_fk',
      columns: [t.tenantId, t.clinicId, t.clinicBranchId],
      foreignColumns: [clinicBranches.tenantId, clinicBranches.clinicId, clinicBranches.id],
    }),
    foreignKey({
      name: 'exam_orders_patient_fk',
      columns: [t.tenantId, t.clinicId, t.patientId],
      foreignColumns: [patients.tenantId, patients.clinicId, patients.id],
    }),
    foreignKey({
      name: 'exam_orders_origin_unit_fk',
      columns: [t.tenantId, t.originLabUnitId],
      foreignColumns: [labUnits.tenantId, labUnits.id],
    }),
    foreignKey({
      name: 'exam_orders_processing_unit_fk',
      columns: [t.tenantId, t.processingLabUnitId],
      foreignColumns: [labUnits.tenantId, labUnits.id],
    }),
    check('exam_orders_status_ck', inList(t.status, ORDER_STATUSES)),
    check('exam_orders_priority_ck', inList(t.priority, ORDER_PRIORITIES)),
    check(
      'exam_orders_header_mode_ck',
      sql`${t.headerModeOverride} IS NULL OR ${inList(t.headerModeOverride, HEADER_MODES)}`,
    ),
    check(
      'exam_orders_cancel_reason_ck',
      sql`${t.status} <> 'CANCELADO' OR length(trim(coalesce(${t.cancelReason}, ''))) > 0`,
    ),
    index('exam_orders_queue_idx').on(t.tenantId, t.status, t.processingLabUnitId),
    tenantIsolation(),
  ],
);

export const examOrderItems = pgTable(
  'exam_order_items',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    orderId: uuid().notNull(),
    examId: uuid().notNull(),
    status: text().notNull().default('PENDENTE'),
    examNameSnapshot: text().notNull(),
    unitPriceSnapshot: numeric({ precision: 12, scale: 2 }).notNull(),
    priceTableItemId: uuid(),
    dueAt: timestamp({ withTimezone: true }),
    submittedBy: uuid().references(() => users.id),
    submittedAt: timestamp({ withTimezone: true }),
    reviewedBy: uuid().references(() => users.id),
    reviewedAt: timestamp({ withTimezone: true }),
    releasedAt: timestamp({ withTimezone: true }),
    cancelReason: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: 'exam_order_items_order_fk',
      columns: [t.tenantId, t.orderId],
      foreignColumns: [examOrders.tenantId, examOrders.id],
    }),
    foreignKey({
      name: 'exam_order_items_exam_fk',
      columns: [t.tenantId, t.examId],
      foreignColumns: [exams.tenantId, exams.id],
    }),
    foreignKey({
      name: 'exam_order_items_price_fk',
      columns: [t.tenantId, t.priceTableItemId],
      foreignColumns: [priceTableItems.tenantId, priceTableItems.id],
    }),
    check('exam_order_items_status_ck', inList(t.status, ORDER_ITEM_STATUSES)),
    check('exam_order_items_price_ck', sql`${t.unitPriceSnapshot} >= 0`),
    check(
      'exam_order_items_cancel_reason_ck',
      sql`${t.status} <> 'CANCELADO' OR length(trim(coalesce(${t.cancelReason}, ''))) > 0`,
    ),
    index('exam_order_items_queue_idx').on(t.tenantId, t.status, t.dueAt),
    tenantIsolation(),
  ],
);

export const samples = pgTable(
  'samples',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    orderId: uuid().notNull(),
    sampleTypeId: uuid().notNull(),
    sampleCode: text().notNull(),
    qrPayload: text().notNull().unique('samples_qr_payload_uq'),
    collectedAt: timestamp({ withTimezone: true }).notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    receivedBy: uuid()
      .notNull()
      .references(() => users.id),
    currentLabUnitId: uuid().notNull(),
    status: text().notNull().default('RECEBIDA'),
    rejectionReasonCode: text(),
    rejectionNotes: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('samples_code_uq').on(t.tenantId, t.sampleCode),
    foreignKey({
      name: 'samples_order_fk',
      columns: [t.tenantId, t.orderId],
      foreignColumns: [examOrders.tenantId, examOrders.id],
    }),
    foreignKey({
      name: 'samples_sample_type_fk',
      columns: [t.tenantId, t.sampleTypeId],
      foreignColumns: [sampleTypes.tenantId, sampleTypes.id],
    }),
    foreignKey({
      name: 'samples_unit_fk',
      columns: [t.tenantId, t.currentLabUnitId],
      foreignColumns: [labUnits.tenantId, labUnits.id],
    }),
    check('samples_status_ck', inList(t.status, SAMPLE_STATUSES)),
    check(
      'samples_rejection_reason_ck',
      sql`${t.rejectionReasonCode} IS NULL OR ${inList(t.rejectionReasonCode, SAMPLE_REJECTION_REASONS)}`,
    ),
    check(
      'samples_rejected_has_reason_ck',
      sql`${t.status} <> 'REJEITADA' OR ${t.rejectionReasonCode} IS NOT NULL`,
    ),
    check('samples_collected_before_received_ck', sql`${t.collectedAt} <= ${t.receivedAt}`),
    tenantIsolation(),
  ],
);

export const sampleOrderItems = pgTable(
  'sample_order_items',
  {
    tenantId: tenantColumn(),
    sampleId: uuid().notNull(),
    orderItemId: uuid().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.sampleId, t.orderItemId] }),
    foreignKey({
      name: 'sample_order_items_sample_fk',
      columns: [t.tenantId, t.sampleId],
      foreignColumns: [samples.tenantId, samples.id],
    }),
    foreignKey({
      name: 'sample_order_items_item_fk',
      columns: [t.tenantId, t.orderItemId],
      foreignColumns: [examOrderItems.tenantId, examOrderItems.id],
    }),
    tenantIsolation(),
  ],
);

export const sampleCustodyEvents = pgTable(
  'sample_custody_events',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    sampleId: uuid().notNull(),
    eventType: text().notNull(),
    fromUnitId: uuid(),
    toUnitId: uuid(),
    actorUserId: uuid()
      .notNull()
      .references(() => users.id),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    notes: text(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: 'sample_custody_events_sample_fk',
      columns: [t.tenantId, t.sampleId],
      foreignColumns: [samples.tenantId, samples.id],
    }),
    foreignKey({
      name: 'sample_custody_events_from_fk',
      columns: [t.tenantId, t.fromUnitId],
      foreignColumns: [labUnits.tenantId, labUnits.id],
    }),
    foreignKey({
      name: 'sample_custody_events_to_fk',
      columns: [t.tenantId, t.toUnitId],
      foreignColumns: [labUnits.tenantId, labUnits.id],
    }),
    check('sample_custody_events_type_ck', inList(t.eventType, CUSTODY_EVENT_TYPES)),
    tenantIsolation(),
  ],
);

export const examResults = pgTable(
  'exam_results',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    orderItemId: uuid().notNull(),
    analyteId: uuid().notNull(),
    revision: integer().notNull().default(1),
    valueRaw: text().notNull(),
    valueNumeric: numeric(),
    valueOption: text(),
    valueText: text(),
    rangeStatus: text().notNull(),
    referenceRangeId: uuid(),
    unitSnapshot: text(),
    methodologySnapshot: text(),
    optimalMinSnapshot: numeric(),
    optimalMaxSnapshot: numeric(),
    criticalMinSnapshot: numeric(),
    criticalMaxSnapshot: numeric(),
    referenceTextSnapshot: text(),
    patientAgeMonthsSnapshot: integer(),
    patientSexSnapshot: text(),
    patientAgeIsEstimatedSnapshot: boolean().notNull().default(false),
    speciesSnapshot: text().notNull(),
    enteredBy: uuid()
      .notNull()
      .references(() => users.id),
    enteredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    isLocked: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('exam_results_revision_uq').on(t.tenantId, t.orderItemId, t.analyteId, t.revision),
    foreignKey({
      name: 'exam_results_item_fk',
      columns: [t.tenantId, t.orderItemId],
      foreignColumns: [examOrderItems.tenantId, examOrderItems.id],
    }),
    foreignKey({
      name: 'exam_results_analyte_fk',
      columns: [t.tenantId, t.analyteId],
      foreignColumns: [analytes.tenantId, analytes.id],
    }),
    foreignKey({
      name: 'exam_results_range_fk',
      columns: [t.tenantId, t.referenceRangeId],
      foreignColumns: [referenceRanges.tenantId, referenceRanges.id],
    }),
    check('exam_results_revision_ck', sql`${t.revision} >= 1`),
    check('exam_results_range_status_ck', inList(t.rangeStatus, RANGE_STATUSES)),
    check(
      'exam_results_patient_sex_ck',
      sql`${t.patientSexSnapshot} IS NULL OR ${inList(t.patientSexSnapshot, PATIENT_SEXES)}`,
    ),
    tenantIsolation(),
  ],
);

export const criticalCommunications = pgTable(
  'critical_communications',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    orderItemId: uuid().notNull(),
    resultId: uuid().notNull(),
    communicatedTo: text().notNull(),
    channel: text().notNull(),
    communicatedAt: timestamp({ withTimezone: true }).notNull(),
    actorUserId: uuid()
      .notNull()
      .references(() => users.id),
    notes: text(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: 'critical_communications_item_fk',
      columns: [t.tenantId, t.orderItemId],
      foreignColumns: [examOrderItems.tenantId, examOrderItems.id],
    }),
    foreignKey({
      name: 'critical_communications_result_fk',
      columns: [t.tenantId, t.resultId],
      foreignColumns: [examResults.tenantId, examResults.id],
    }),
    tenantIsolation(),
  ],
);

export const notifiableDiseaseReports = pgTable(
  'notifiable_disease_reports',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    orderItemId: uuid().notNull(),
    reportedAt: timestamp({ withTimezone: true }).notNull(),
    channel: text().notNull(),
    protocol: text(),
    notes: text(),
    actorUserId: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: 'notifiable_disease_reports_item_fk',
      columns: [t.tenantId, t.orderItemId],
      foreignColumns: [examOrderItems.tenantId, examOrderItems.id],
    }),
    tenantIsolation(),
  ],
);
