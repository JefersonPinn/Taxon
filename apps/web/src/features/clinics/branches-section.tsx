import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createClinicBranchRequestSchema,
  type ClinicBranchView,
  type ClinicView,
  type CreateClinicBranchRequest,
  type UpdateClinicBranchRequest,
} from '@taxon/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useBranchList, useSaveBranch } from './api';
import { cabecalhoOpcoes } from './options';
import { clinicsMessages as m } from './messages';
import { createBranchFormSchema, updateBranchFormSchema, type BranchFormValues } from './schemas';

type EdicaoFilial = { readonly id: null } | ClinicBranchView;

/** Filiais de uma clínica, abaixo da tabela de clínicas. A chave da lista inclui o clinicId. */
export function BranchesSection({ clinica }: { readonly clinica: ClinicView }) {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'clinic.manage', {});
  const lista = useBranchList(clinica.id);
  const [edicao, setEdicao] = useState<EdicaoFilial | null>(null);
  const filiais = lista.items;
  const titulo = m.branchesOf(clinica.tradeName);

  return (
    <section aria-labelledby="titulo-filiais" className="flex flex-col gap-4 border-t pt-6">
      <header className="flex items-center justify-between">
        <h2 id="titulo-filiais" className="text-xl font-semibold tracking-tight">
          {titulo}
        </h2>
        {podeGerenciar && edicao === null && (
          <Button
            onClick={() => {
              setEdicao({ id: null });
            }}
          >
            <Plus aria-hidden className="size-4" />
            {m.branchCreate}
          </Button>
        )}
      </header>

      {edicao !== null && (
        <BranchForm
          key={edicao.id ?? 'nova'}
          clinicId={clinica.id}
          edicao={edicao}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-filiais" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.branchTableName}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.cnpj}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.branchTablePhone}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.branchTableHeader}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.branchTableStatus}
            </th>
            {podeGerenciar && (
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">{m.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {filiais.map((f) => (
            <tr key={f.id} className="border-b">
              <td className="py-2">{f.name}</td>
              <td className="num py-2">{f.cnpj ?? '—'}</td>
              <td className="num py-2">{f.phone ?? '—'}</td>
              <td className="py-2">
                {f.headerMode === null ? m.inheritHeaderMode : m.headerModes[f.headerMode]}
              </td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {f.isActive ? m.active : m.inactive}
                </span>
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={m.edit(f.name)}
                    onClick={() => {
                      setEdicao(f);
                    }}
                  >
                    <Pencil aria-hidden className="size-4" />
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {lista.isSuccess && filiais.length === 0 && (
        <p className="text-sm text-muted-foreground">{m.branchesEmpty}</p>
      )}
      {lista.isPending && <p className="text-sm text-muted-foreground">{m.loading}</p>}
      {lista.hasNextPage && (
        <Button
          variant="outline"
          className="self-start"
          disabled={lista.isFetchingNextPage}
          onClick={() => void lista.fetchNextPage()}
        >
          {m.loadMore}
        </Button>
      )}
    </section>
  );
}

function BranchForm({
  clinicId,
  edicao,
  onDone,
}: {
  readonly clinicId: string;
  readonly edicao: EdicaoFilial;
  readonly onDone: () => void;
}) {
  const salvar = useSaveBranch(clinicId);
  const nova = edicao.id === null;
  const { register, handleSubmit, formState } = useForm<
    BranchFormValues,
    unknown,
    CreateClinicBranchRequest | UpdateClinicBranchRequest
  >({
    resolver: zodResolver(nova ? createBranchFormSchema : updateBranchFormSchema),
    defaultValues: nova
      ? {
          name: '',
          cnpj: '',
          phone: '',
          email: '',
          headerMode: '',
          isActive: true,
          address: {
            cep: '',
            street: '',
            number: '',
            complement: '',
            district: '',
            city: '',
            uf: '',
          },
        }
      : {
          name: edicao.name,
          cnpj: edicao.cnpj ?? '',
          phone: edicao.phone ?? '',
          email: edicao.email ?? '',
          headerMode: edicao.headerMode ?? '',
          isActive: edicao.isActive,
          address: {
            cep: edicao.address?.cep ?? '',
            street: edicao.address?.street ?? '',
            number: edicao.address?.number ?? '',
            complement: edicao.address?.complement ?? '',
            district: edicao.address?.district ?? '',
            city: edicao.address?.city ?? '',
            uf: edicao.address?.uf ?? '',
          },
        },
  });
  const erros = formState.errors;

  const enviar = async (body: CreateClinicBranchRequest | UpdateClinicBranchRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createClinicBranchRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-filial"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h3 id="titulo-form-filial" className="text-lg font-medium">
        {nova ? m.branchFormCreate : m.branchFormEdit}
      </h3>
      <FormError message={salvar.error?.message ?? null} />
      <Field label={m.branchName} error={erros.name?.message} {...register('name')} />
      <Field label={m.cnpj} error={erros.cnpj?.message} {...register('cnpj')} />
      <Field label={m.branchPhone} error={erros.phone?.message} {...register('phone')} />
      <Field label={m.branchEmail} error={erros.email?.message} {...register('email')} />
      <SelectField
        label={m.branchHeaderMode}
        placeholder={m.inheritHeaderMode}
        options={cabecalhoOpcoes}
        error={erros.headerMode?.message}
        {...register('headerMode')}
      />
      <fieldset className="flex flex-col gap-4 rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">{m.addressTitle}</legend>
        <Field label={m.cep} error={erros.address?.cep?.message} {...register('address.cep')} />
        <Field
          label={m.street}
          error={erros.address?.street?.message}
          {...register('address.street')}
        />
        <Field
          label={m.number}
          error={erros.address?.number?.message}
          {...register('address.number')}
        />
        <Field
          label={m.complement}
          error={erros.address?.complement?.message}
          {...register('address.complement')}
        />
        <Field
          label={m.district}
          error={erros.address?.district?.message}
          {...register('address.district')}
        />
        <Field label={m.city} error={erros.address?.city?.message} {...register('address.city')} />
        <Field label={m.uf} error={erros.address?.uf?.message} {...register('address.uf')} />
      </fieldset>
      {!nova && <CheckboxField label={m.active} {...register('isActive')} />}
      <div className="flex gap-2">
        <Button type="submit" disabled={formState.isSubmitting}>
          {m.save}
        </Button>
        <Button variant="outline" onClick={onDone}>
          {m.cancel}
        </Button>
      </div>
    </form>
  );
}
