import { z } from 'zod';
import { PATIENT_SEXES, type PatientSex } from '../domain/enums.js';
import { emailSchema, phoneSchema } from '../organization/contact.js';
import { pageQuerySchema } from '../pagination.js';

const texto = (max: number) => z.string().trim().min(1).max(max);
const naoVazio = (v: object) => Object.keys(v).length > 0;

/**
 * Tutor (PLANEJAMENTO §4.1 e §7.4). Telefone e e-mail são gravados cifrados; o nome fica em
 * claro. A clínica é opcional no corpo: o lab precisa informá-la (422 no caso de uso), o
 * portal da clínica a deduz do escopo (Fase 4).
 */
const tutor = {
  name: texto(200),
  phone: phoneSchema.nullable().optional(),
  email: emailSchema.nullable().optional(),
  notes: texto(2000).nullable().optional(),
};

export const createTutorRequestSchema = z.strictObject({
  clinicId: z.uuid().optional(),
  ...tutor,
});
export type CreateTutorRequest = z.infer<typeof createTutorRequestSchema>;

export const updateTutorRequestSchema = z
  .strictObject({ ...tutor, name: tutor.name.optional() })
  .refine(naoVazio);
export type UpdateTutorRequest = z.infer<typeof updateTutorRequestSchema>;

export const tutorListQuerySchema = pageQuerySchema.extend({ clinicId: z.uuid().optional() });
export type TutorListQuery = z.infer<typeof tutorListQuerySchema>;

export interface TutorView {
  readonly id: string;
  readonly clinicId: string;
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly notes: string | null;
}

/** Paciente (PLANEJAMENTO §7.4): pertence a uma clínica e não muda de clínica. */
const paciente = {
  tutorId: z.uuid().nullable().optional(),
  name: texto(100),
  speciesId: z.uuid(),
  breed: texto(100).nullable().optional(),
  sex: z.enum(PATIENT_SEXES),
  neutered: z.boolean().nullable().optional(),
  birthDate: z.iso.date().nullable().optional(),
  birthDateIsEstimated: z.boolean(),
  microchip: z
    .string()
    .transform((v) => v.replace(/\s/g, '').toUpperCase())
    .pipe(z.string().min(1).max(20))
    .nullable()
    .optional(),
  notes: texto(2000).nullable().optional(),
};

export const createPatientRequestSchema = z.strictObject({
  clinicId: z.uuid().optional(),
  ...paciente,
  birthDateIsEstimated: paciente.birthDateIsEstimated.default(false),
});
export type CreatePatientRequest = z.infer<typeof createPatientRequestSchema>;

export const updatePatientRequestSchema = z
  .strictObject({
    ...paciente,
    name: paciente.name.optional(),
    speciesId: paciente.speciesId.optional(),
    sex: paciente.sex.optional(),
    birthDateIsEstimated: paciente.birthDateIsEstimated.optional(),
  })
  .refine(naoVazio);
export type UpdatePatientRequest = z.infer<typeof updatePatientRequestSchema>;

export const patientListQuerySchema = pageQuerySchema.extend({
  clinicId: z.uuid().optional(),
  tutorId: z.uuid().optional(),
});
export type PatientListQuery = z.infer<typeof patientListQuerySchema>;

export interface PatientView {
  readonly id: string;
  readonly clinicId: string;
  readonly tutorId: string | null;
  readonly name: string;
  readonly speciesId: string;
  readonly breed: string | null;
  readonly sex: PatientSex;
  readonly neutered: boolean | null;
  readonly birthDate: string | null;
  readonly birthDateIsEstimated: boolean;
  readonly microchip: string | null;
  readonly notes: string | null;
}
