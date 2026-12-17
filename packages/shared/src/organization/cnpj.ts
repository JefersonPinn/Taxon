import { z } from 'zod';

const FORMATO = /^[0-9A-Z]{12}[0-9]{2}$/;
const PESOS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/** Módulo 11 sobre o valor ASCII − 48 de cada caractere (Receita Federal, CNPJ alfanumérico). */
const digito = (base: string): number => {
  const pesos = PESOS.slice(PESOS.length - base.length);
  const soma = pesos.reduce((acc, peso, i) => acc + (base.charCodeAt(i) - 48) * peso, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
};

const valido = (cnpj: string): boolean => {
  if (!FORMATO.test(cnpj) || /^(.)\1*$/.test(cnpj)) {
    return false;
  }
  const primeiro = digito(cnpj.slice(0, 12));
  const segundo = digito(cnpj.slice(0, 12) + String(primeiro));
  return cnpj.slice(12) === `${String(primeiro)}${String(segundo)}`;
};

/** CNPJ numérico ou alfanumérico; aceita máscara e guarda só os 14 caracteres, em maiúsculas. */
export const cnpjSchema = z
  .string()
  .transform((v) => v.trim().toUpperCase().replace(/[./-]/g, ''))
  .refine(valido);
