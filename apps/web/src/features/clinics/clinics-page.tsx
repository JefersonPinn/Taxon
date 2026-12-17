import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createClinicRequestSchema,
  type ClinicView,
  type CreateClinicRequest,
  type UpdateClinicRequest,
} from '@taxon/shared';
import { Building2, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { BranchesSection } from './branches-section';
import { useAllPriceTables } from '@/lib/api/lookups';
import { useClinicList, useSaveClinic } from './api';
import { cabecalhoOpcoes, faturamentoOpcoes } from './options';
import { clinicsMessages as m } from './messages';
import { createClinicFormSchema, updateClinicFormSchema, type ClinicFormValues } from './schemas';

type Edicao = { readonly id: null } | ClinicView;

/**
 * Cadastro de clínicas e suas filiais (PLANEJAMENTO §15): lista paginada por cursor, formulário
 * com o schema do shared e ações só para quem tem a permissão (a segurança é do backend).
 */
export function ClinicsPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'clinic.manage', {});
  const podePrecos = can(grants, 'price_table.manage', {});
  const lista = useClinicList();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [filiais, setFiliais] = useState<ClinicView | null>(null);
  const clinicas = lista.items;

  return (
    <section aria-labelledby="titulo-clinicas" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-clinicas" className="text-2xl font-semibold tracking-tight">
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
        <ClinicForm
          key={edicao.id ?? 'nova'}
          edicao={edicao}
          podePrecos={podePrecos}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-clinicas" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.tradeName}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.legalName}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.cnpj}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.billingMode}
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
          {clinicas.map((c) => (
            <tr key={c.id} className="border-b">
              <td className="py-2">{c.tradeName}</td>
              <td className="py-2">{c.legalName}</td>
              <td className="num py-2">{c.cnpj ?? '—'}</td>
              <td className="py-2">{m.billingModes[c.billingMode]}</td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {c.isActive ? m.active : m.inactive}
                </span>
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={m.branchesOf(c.tradeName)}
                      onClick={() => {
                        setFiliais(c);
                      }}
                    >
                      <Building2 aria-hidden className="size-4" />
                      {m.branches}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={m.edit(c.tradeName)}
                      onClick={() => {
                        setEdicao(c);
                      }}
                    >
                      <Pencil aria-hidden className="size-4" />
                    </Button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {lista.isSuccess && clinicas.length === 0 && (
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

      {filiais !== null && <BranchesSection key={filiais.id} clinica={filiais} />}
    </section>
  );
}

function ClinicForm({
  edicao,
  podePrecos,
  onDone,
}: {
  readonly edicao: Edicao;
  readonly podePrecos: boolean;
  readonly onDone: () => void;
}) {
  const salvar = useSaveClinic();
  const nova = edicao.id === null;
  const mostraTabela = podePrecos && !nova;
  const tabelas = useAllPriceTables(mostraTabela);
  const { register, handleSubmit, formState } = useForm<
    ClinicFormValues,
    unknown,
    CreateClinicRequest | UpdateClinicRequest
  >({
    resolver: zodResolver(nova ? createClinicFormSchema : updateClinicFormSchema(podePrecos)),
    defaultValues: nova
      ? {
          legalName: '',
          tradeName: '',
          cnpj: '',
          billingMode: 'CONSOLIDATED',
          defaultHeaderMode: 'LAB_DEFAULT',
          isActive: true,
          priceTableId: '',
        }
      : {
          legalName: edicao.legalName,
          tradeName: edicao.tradeName,
          cnpj: edicao.cnpj ?? '',
          billingMode: edicao.billingMode,
          defaultHeaderMode: edicao.defaultHeaderMode,
          isActive: edicao.isActive,
          priceTableId: edicao.priceTableId ?? '',
        },
  });

  const enviar = async (body: CreateClinicRequest | UpdateClinicRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createClinicRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-clinica"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-clinica" className="text-lg font-medium">
        {nova ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      <Field
        label={m.legalName}
        error={formState.errors.legalName?.message}
        {...register('legalName')}
      />
      <Field
        label={m.tradeName}
        error={formState.errors.tradeName?.message}
        {...register('tradeName')}
      />
      <Field label={m.cnpj} error={formState.errors.cnpj?.message} {...register('cnpj')} />
      <SelectField
        label={m.billingMode}
        options={faturamentoOpcoes}
        error={formState.errors.billingMode?.message}
        {...register('billingMode')}
      />
      <SelectField
        label={m.defaultHeaderMode}
        options={cabecalhoOpcoes}
        error={formState.errors.defaultHeaderMode?.message}
        {...register('defaultHeaderMode')}
      />
      {mostraTabela && tabelas.isSuccess && (
        <SelectField
          label={m.priceTable}
          placeholder={m.noPriceTable}
          options={tabelas.data.map((t) => ({ value: t.id, label: t.name }))}
          {...register('priceTableId')}
        />
      )}
      {mostraTabela && tabelas.error !== null && <FormError message={tabelas.error.message} />}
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
