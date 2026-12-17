import { addressSchema, type Address } from '@taxon/shared';

/** A coluna `address` é `jsonb NOT NULL DEFAULT '{}'`: objeto vazio é endereço não informado. */
export const addressFromDb = (valor: Record<string, unknown>): Address | null =>
  Object.keys(valor).length === 0 ? null : addressSchema.parse(valor);

export const addressToDb = (address: Address | null): string => JSON.stringify(address ?? {});
