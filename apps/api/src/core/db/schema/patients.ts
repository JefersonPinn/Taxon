import { PATIENT_SEXES } from '@taxon/shared';
import {
  boolean,
  check,
  date,
  foreignKey,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { bytea, createdAt, inList, tenantIsolation, updatedAt } from './_shared.js';
import { tenantColumn } from './_tenant.js';
import { species } from './catalog.js';
import { clinics } from './organization.js';

/**
 * Tutores e pacientes (PLANEJAMENTO §7.4). O paciente pertence a uma clínica (RN-PAT-01):
 * FKs (tenant, clínica, id) garantem que tutor e paciente são da mesma clínica.
 * Dados pessoais do tutor ficam cifrados com a chave do tutor (`dek_enc`), que pode ser
 * destruída para crypto-shredding (RN-LGPD-04).
 */

export const tutors = pgTable(
  'tutors',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    clinicId: uuid().notNull(),
    name: text().notNull(),
    phoneEnc: bytea(),
    emailEnc: bytea(),
    dekEnc: bytea(),
    notes: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('tutors_clinic_uq').on(t.tenantId, t.clinicId, t.id),
    foreignKey({
      name: 'tutors_clinic_fk',
      columns: [t.tenantId, t.clinicId],
      foreignColumns: [clinics.tenantId, clinics.id],
    }),
    tenantIsolation(),
  ],
);

export const patients = pgTable(
  'patients',
  {
    tenantId: tenantColumn(),
    id: uuid().notNull(),
    clinicId: uuid().notNull(),
    tutorId: uuid(),
    name: text().notNull(),
    speciesId: uuid().notNull(),
    breed: text(),
    sex: text().notNull(),
    neutered: boolean(),
    birthDate: date(),
    birthDateIsEstimated: boolean().notNull().default(false),
    microchip: text(),
    notes: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique('patients_clinic_uq').on(t.tenantId, t.clinicId, t.id),
    foreignKey({
      name: 'patients_clinic_fk',
      columns: [t.tenantId, t.clinicId],
      foreignColumns: [clinics.tenantId, clinics.id],
    }),
    foreignKey({
      name: 'patients_tutor_fk',
      columns: [t.tenantId, t.clinicId, t.tutorId],
      foreignColumns: [tutors.tenantId, tutors.clinicId, tutors.id],
    }),
    foreignKey({
      name: 'patients_species_fk',
      columns: [t.tenantId, t.speciesId],
      foreignColumns: [species.tenantId, species.id],
    }),
    check('patients_sex_ck', inList(t.sex, PATIENT_SEXES)),
    tenantIsolation(),
  ],
);
