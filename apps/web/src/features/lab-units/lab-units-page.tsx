import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createLabUnitRequestSchema,
  type CreateLabUnitRequest,
  type LabUnitView,
  type UpdateLabUnitRequest,
} from '@taxon/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError } from '@/components/ui/field';
import { AddressFieldset, addressToForm } from '@/components/address-fieldset';
import { useMe } from '@/features/auth/session';
import { useLabUnitsList, useSaveLabUnit } from './api';
import { labUnitMessages as m } from './messages';
import {
  createLabUnitFormSchema,
  updateLabUnitFormSchema,
  type LabUnitFormValues,
} from './schemas';

type Edicao = { readonly id: null } | LabUnitView;

/** Cidade/UF do endereço, quando a unidade tem endereço cadastrado. */
const cidadeUf = (u: LabUnitView) =>
  u.address === null ? '—' : `${u.address.city}/${u.address.uf}`;

/**
 * Cadastro de unidades (PLANEJAMENTO §15): lista paginada por cursor, formulário com o schema
 * do shared e ações só para quem tem `lab_unit.manage` (a segurança é do backend).
 */
export function LabUnitsPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'lab_unit.manage', {});
  const lista = useLabUnitsList();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const unidades = lista.items;

  return (
    <section aria-labelledby="titulo-unidades" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-unidades" className="text-2xl font-semibold tracking-tight">
          {m.title}
        </h1>
        {podeGerenciar && edicao === null && (
          <Button
            onClick={() => {
              setEdicao({ id: null });
            }}
          >
            <Plus aria-hidden className="size-4" />
            {m.create}
          </Button>
        )}
      </header>

      {edicao !== null && (
        <LabUnitForm
          key={edicao.id ?? 'nova'}
          edicao={edicao}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-unidades" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.code}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.name}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.city}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.phone}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.status}
            </th>
            {podeGerenciar && (
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">{m.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {unidades.map((u) => (
            <tr key={u.id} className="border-b">
              <td className="py-2 font-mono">{u.code}</td>
              <td className="py-2">{u.name}</td>
              <td className="py-2">{cidadeUf(u)}</td>
              <td className="py-2">{u.phone ?? '—'}</td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {u.isActive ? m.active : m.inactive}
                </span>
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={m.edit(u.name)}
                    onClick={() => {
                      setEdicao(u);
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

      {lista.isSuccess && unidades.length === 0 && (
        <p className="text-sm text-muted-foreground">{m.empty}</p>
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

function LabUnitForm({ edicao, onDone }: { readonly edicao: Edicao; readonly onDone: () => void }) {
  const salvar = useSaveLabUnit();
  const nova = edicao.id === null;
  const { register, handleSubmit, formState } = useForm<
    LabUnitFormValues,
    unknown,
    CreateLabUnitRequest | UpdateLabUnitRequest
  >({
    resolver: zodResolver(nova ? createLabUnitFormSchema : updateLabUnitFormSchema),
    defaultValues: nova
      ? {
          code: '',
          name: '',
          cnpj: '',
          crmvRegistration: '',
          phone: '',
          isActive: true,
          address: addressToForm(null),
        }
      : {
          code: edicao.code,
          name: edicao.name,
          cnpj: edicao.cnpj ?? '',
          crmvRegistration: edicao.crmvRegistration ?? '',
          phone: edicao.phone ?? '',
          isActive: edicao.isActive,
          address: addressToForm(edicao.address),
        },
  });
  const erros = formState.errors;

  const enviar = async (body: CreateLabUnitRequest | UpdateLabUnitRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createLabUnitRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-unidade"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-unidade" className="text-lg font-medium">
        {nova ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      {nova && (
        <Field label={m.code} error={formState.errors.code?.message} {...register('code')} />
      )}
      <Field label={m.name} error={formState.errors.name?.message} {...register('name')} />
      <Field label={m.cnpj} error={formState.errors.cnpj?.message} {...register('cnpj')} />
      <Field
        label={m.crmvRegistration}
        error={formState.errors.crmvRegistration?.message}
        {...register('crmvRegistration')}
      />
      <Field label={m.phone} error={formState.errors.phone?.message} {...register('phone')} />
      <AddressFieldset
        campo={(nome) => ({
          ...register(`address.${nome}`),
          error: erros.address?.[nome]?.message,
        })}
      />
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
