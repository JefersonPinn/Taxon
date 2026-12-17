import { z } from 'zod';

export const BRAZILIAN_STATES = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;
export type BrazilianState = (typeof BRAZILIAN_STATES)[number];

const texto = (max: number) => z.string().trim().min(1).max(max);

/** Endereço brasileiro estruturado, usado no cabeçalho do laudo e no demonstrativo. */
export const addressSchema = z.strictObject({
  cep: z
    .string()
    .transform((v) => v.trim().replace(/[.-]/g, ''))
    .pipe(z.string().regex(/^\d{8}$/)),
  street: texto(200),
  number: texto(20),
  complement: texto(100).nullable().optional(),
  district: texto(100),
  city: texto(100),
  uf: z.string().trim().toUpperCase().pipe(z.enum(BRAZILIAN_STATES)),
});
export type Address = z.infer<typeof addressSchema>;

/** Telefone com DDD; aceita máscara e guarda só os 10 ou 11 dígitos. */
export const phoneSchema = z
  .string()
  .transform((v) => v.replace(/[\s().-]/g, ''))
  .pipe(z.string().regex(/^\d{10,11}$/));

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
