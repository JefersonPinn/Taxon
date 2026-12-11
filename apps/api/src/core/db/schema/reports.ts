import { sql } from 'drizzle-orm';
import { SIGNATURE_METHODS } from '@taxon/shared';
import {
  boolean,
  char,
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, inList, tenantIsolation } from './_shared.js';
import { tenantColumn } from './_tenant.js';
import { examOrderItems } from './operations.js';
import { files } from './organization.js';
import { users } from './platform.js';

/**
 * Laudos versionados (PLANEJAMENTO §7.6 e §10). Append-only: a versão vigente é a de maior
 * número; uma retificação é uma nova linha com motivo e referência à versão substituída.
 */

export const labReports = pgTable(
  'lab_reports',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    orderItemId: uuid().notNull(),
    versionNumber: integer().notNull(),
    resultRevision: integer().notNull(),
    reportSnapshot: jsonb().notNull(),
    headerSnapshot: jsonb().notNull(),
    signerUserId: uuid()
      .notNull()
      .references(() => users.id),
    signerCredentialSnapshot: jsonb().notNull(),
    signedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    signatureMethod: text().notNull(),
    signatureManifest: jsonb().notNull(),
    signatureValue: text().notNull(),
    snapshotSha256: char({ length: 64 }).notNull(),
    verificationCode: text().notNull().unique('lab_reports_verification_code_uq'),
    independentReview: boolean().notNull(),
    amendmentReason: text(),
    supersedesReportId: uuid(),
    nullified: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('lab_reports_version_uq').on(t.tenantId, t.orderItemId, t.versionNumber),
    foreignKey({
      name: 'lab_reports_item_fk',
      columns: [t.tenantId, t.orderItemId],
      foreignColumns: [examOrderItems.tenantId, examOrderItems.id],
    }),
    foreignKey({
      name: 'lab_reports_supersedes_fk',
      columns: [t.tenantId, t.supersedesReportId],
      foreignColumns: [t.tenantId, t.id],
    }),
    check('lab_reports_version_ck', sql`${t.versionNumber} >= 1`),
    check('lab_reports_signature_method_ck', inList(t.signatureMethod, SIGNATURE_METHODS)),
    check('lab_reports_sha256_ck', sql`${t.snapshotSha256} ~ '^[0-9a-f]{64}$'`),
    // Versão 1 ⇔ sem motivo e sem versão substituída; retificações exigem ambos (RN-REP-07).
    check(
      'lab_reports_amendment_ck',
      sql`(${t.versionNumber} = 1) = (${t.amendmentReason} IS NULL)
      AND (${t.versionNumber} = 1) = (${t.supersedesReportId} IS NULL)`,
    ),
    check(
      'lab_reports_amendment_length_ck',
      sql`${t.amendmentReason} IS NULL OR length(trim(${t.amendmentReason})) >= 15`,
    ),
    tenantIsolation(),
  ],
);

export const labReportArtifacts = pgTable(
  'lab_report_artifacts',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    reportId: uuid().notNull(),
    pdfFileId: uuid().notNull(),
    pdfSha256: char({ length: 64 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('lab_report_artifacts_report_uq').on(t.tenantId, t.reportId),
    foreignKey({
      name: 'lab_report_artifacts_report_fk',
      columns: [t.tenantId, t.reportId],
      foreignColumns: [labReports.tenantId, labReports.id],
    }),
    foreignKey({
      name: 'lab_report_artifacts_file_fk',
      columns: [t.tenantId, t.pdfFileId],
      foreignColumns: [files.tenantId, files.id],
    }),
    check('lab_report_artifacts_sha256_ck', sql`${t.pdfSha256} ~ '^[0-9a-f]{64}$'`),
    tenantIsolation(),
  ],
);
