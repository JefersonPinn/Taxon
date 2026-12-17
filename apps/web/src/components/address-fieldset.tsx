import type { Address } from '@taxon/shared';
import type { ComponentProps } from 'react';
import { z } from 'zod';
import { Field } from '@/components/ui/field';

const ADDRESS_FIELDS = ['cep', 'street', 'number', 'complement', 'district', 'city', 'uf'] as const;
export type AddressField = (typeof ADDRESS_FIELDS)[number];

const LABELS = {
  cep: 'CEP',
  street: 'Logradouro',
  number: 'Número',
  complement: 'Complemento',
  district: 'Bairro',
  city: 'Cidade',
  uf: 'UF',
} as const satisfies Record<AddressField, string>;

/** Valores crus do grupo de endereço no formulário. */
export const addressFormSchema = z.object({
  cep: z.string(),
  street: z.string(),
  number: z.string(),
  complement: z.string(),
  district: z.string(),
  city: z.string(),
  uf: z.string(),
});
export type AddressFormValues = z.input<typeof addressFormSchema>;

export const addressToForm = (a: Address | null): AddressFormValues => ({
  cep: a?.cep ?? '',
  street: a?.street ?? '',
  number: a?.number ?? '',
  complement: a?.complement ?? '',
  district: a?.district ?? '',
  city: a?.city ?? '',
  uf: a?.uf ?? '',
});

/**
 * O endereço é um grupo: vazio vai à API como `null`; com algum campo preenchido, vai inteiro
 * e os obrigatórios são validados pelo `addressSchema` do shared.
 */
export const addressFromForm = (e: AddressFormValues) =>
  Object.values(e).some((campo) => campo.trim() !== '')
    ? { ...e, complement: e.complement.trim() === '' ? null : e.complement }
    : null;

type CampoProps = Omit<ComponentProps<typeof Field>, 'label'>;

/** Campos do endereço; `campo` liga cada um ao formulário (register e erro). */
export function AddressFieldset({ campo }: { readonly campo: (nome: AddressField) => CampoProps }) {
  return (
    <fieldset className="flex flex-col gap-4 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">Endereço</legend>
      {ADDRESS_FIELDS.map((nome) => (
        <Field key={nome} label={LABELS[nome]} {...campo(nome)} />
      ))}
    </fieldset>
  );
}
