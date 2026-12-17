import { sql } from 'drizzle-orm';
import { RANGE_SEXES, RESULT_TYPES } from '@taxon/shared';
import {
  boolean,
  check,
  foreignKey,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, inList, tenantIsolation, updatedAt } from './_shared.js';
import { tenantColumn } from './_tenant.js';
import { users } from './platform.js';

/**
 * Catálogo (PLANEJAMENTO §7.3). As constraints EXCLUDE de vigência e os triggers de
 * imutabilidade ficam na migration SQL manual (o Drizzle não as gera).
 */

export const species = pgTable(
  'species',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    commonName: text().notNull(),
    scientificName: text(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    uniqueIndex('species_name_uq').on(t.tenantId, sql`lower(${t.commonName})`),
    tenantIsolation(),
  ],
);

export const sampleTypes = pgTable(
  'sample_types',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    name: text().notNull(),
    container: text(),
    instructions: text(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.id] }), tenantIsolation()],
);

export const analytes = pgTable(
  'analytes',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    unit: text(),
    resultType: text().notNull(),
    decimals: smallint().notNull().default(2),
    methodology: text(),
    qualitativeOptions: jsonb(),
    formula: text(),
    isNotifiable: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('analytes_code_uq').on(t.tenantId, t.code),
    check('analytes_result_type_ck', inList(t.resultType, RESULT_TYPES)),
    check('analytes_decimals_ck', sql`${t.decimals} BETWEEN 0 AND 6`),
    check(
      'analytes_formula_ck',
      sql`(${t.resultType} = 'CALCULATED') = (${t.formula} IS NOT NULL)`,
    ),
    check(
      'analytes_qualitative_options_ck',
      sql`${t.resultType} <> 'QUALITATIVE' OR CASE WHEN jsonb_typeof(${t.qualitativeOptions}) = 'array' THEN jsonb_array_length(${t.qualitativeOptions}) > 0 ELSE false END`,
    ),
    tenantIsolation(),
  ],
);

export const exams = pgTable(
  'exams',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    sampleTypeId: uuid().notNull(),
    turnaroundHours: integer().notNull(),
    urgentFactor: numeric({ precision: 4, scale: 2 }).notNull().default('1'),
    isNotifiable: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('exams_code_uq').on(t.tenantId, t.code),
    foreignKey({
      name: 'exams_sample_type_fk',
      columns: [t.tenantId, t.sampleTypeId],
      foreignColumns: [sampleTypes.tenantId, sampleTypes.id],
    }),
    check('exams_turnaround_ck', sql`${t.turnaroundHours} > 0`),
    check('exams_urgent_factor_ck', sql`${t.urgentFactor} >= 1`),
    tenantIsolation(),
  ],
);

export const examAnalytes = pgTable(
  'exam_analytes',
  {
    tenantId: tenantColumn(),
    examId: uuid().notNull(),
    analyteId: uuid().notNull(),
    displayOrder: integer().notNull(),
    section: text(),
    isRequired: boolean().notNull().default(true),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.examId, t.analyteId] }),
    foreignKey({
      name: 'exam_analytes_exam_fk',
      columns: [t.tenantId, t.examId],
      foreignColumns: [exams.tenantId, exams.id],
    }),
    foreignKey({
      name: 'exam_analytes_analyte_fk',
      columns: [t.tenantId, t.analyteId],
      foreignColumns: [analytes.tenantId, analytes.id],
    }),
    tenantIsolation(),
  ],
);

export const referenceRanges = pgTable(
  'reference_ranges',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    analyteId: uuid().notNull(),
    speciesId: uuid().notNull(),
    sex: text().notNull(),
    minAgeMonths: integer(),
    maxAgeMonths: integer(),
    optimalMin: numeric(),
    optimalMax: numeric(),
    criticalMin: numeric(),
    criticalMax: numeric(),
    referenceText: text(),
    validFrom: timestamp({ withTimezone: true }).notNull().defaultNow(),
    validTo: timestamp({ withTimezone: true }),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: 'reference_ranges_analyte_fk',
      columns: [t.tenantId, t.analyteId],
      foreignColumns: [analytes.tenantId, analytes.id],
    }),
    foreignKey({
      name: 'reference_ranges_species_fk',
      columns: [t.tenantId, t.speciesId],
      foreignColumns: [species.tenantId, species.id],
    }),
    check('reference_ranges_sex_ck', inList(t.sex, RANGE_SEXES)),
    check('reference_ranges_min_age_ck', sql`${t.minAgeMonths} IS NULL OR ${t.minAgeMonths} >= 0`),
    check(
      'reference_ranges_age_order_ck',
      sql`${t.minAgeMonths} IS NULL OR ${t.maxAgeMonths} IS NULL OR ${t.minAgeMonths} < ${t.maxAgeMonths}`,
    ),
    check(
      'reference_ranges_limits_order_ck',
      sql`(${t.criticalMin} IS NULL OR ${t.optimalMin} IS NULL OR ${t.criticalMin} <= ${t.optimalMin})
      AND (${t.optimalMin} IS NULL OR ${t.optimalMax} IS NULL OR ${t.optimalMin} <= ${t.optimalMax})
      AND (${t.optimalMax} IS NULL OR ${t.criticalMax} IS NULL OR ${t.optimalMax} <= ${t.criticalMax})
      AND (${t.criticalMin} IS NULL OR ${t.criticalMax} IS NULL OR ${t.criticalMin} < ${t.criticalMax})`,
    ),
    check(
      'reference_ranges_validity_ck',
      sql`${t.validTo} IS NULL OR ${t.validTo} > ${t.validFrom}`,
    ),
    tenantIsolation(),
  ],
);

export const priceTables = pgTable(
  'price_tables',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    name: text().notNull(),
    isDefault: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    uniqueIndex('price_tables_one_default_per_tenant')
      .on(t.tenantId)
      .where(sql`${t.isDefault}`),
    tenantIsolation(),
  ],
);

export const priceTableItems = pgTable(
  'price_table_items',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    priceTableId: uuid().notNull(),
    examId: uuid().notNull(),
    price: numeric({ precision: 12, scale: 2 }).notNull(),
    validFrom: timestamp({ withTimezone: true }).notNull().defaultNow(),
    validTo: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: 'price_table_items_table_fk',
      columns: [t.tenantId, t.priceTableId],
      foreignColumns: [priceTables.tenantId, priceTables.id],
    }),
    foreignKey({
      name: 'price_table_items_exam_fk',
      columns: [t.tenantId, t.examId],
      foreignColumns: [exams.tenantId, exams.id],
    }),
    check('price_table_items_price_ck', sql`${t.price} >= 0`),
    check(
      'price_table_items_validity_ck',
      sql`${t.validTo} IS NULL OR ${t.validTo} > ${t.validFrom}`,
    ),
    tenantIsolation(),
  ],
);
