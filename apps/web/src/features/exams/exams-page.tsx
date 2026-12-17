import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createExamRequestSchema,
  type CreateExamRequest,
  type ExamView,
  type UpdateExamRequest,
} from '@taxon/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { decimalPtBr } from '@/lib/format';
import { useAllAnalytes, useAllSampleTypes } from '@/lib/api/lookups';
import { useExamList, useSaveExam } from './api';
import { examsMessages as m } from './messages';
import {
  createExamFormSchema,
  updateExamFormSchema,
  type ComposicaoAtual,
  type ExamFormValues,
} from './schemas';

type Edicao = { readonly id: null } | ExamView;

/**
 * Exames (PLANEJAMENTO §7.3 e §15): leitura para qualquer sessão; cadastro e edição com
 * `catalog.manage`. Tipo de amostra e analitos vêm das listas do catálogo.
 */
export function ExamsPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'catalog.manage', {});
  const lista = useExamList();
  const tipos = useAllSampleTypes();
  const analitos = useAllAnalytes();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const exames = lista.items;
  const nomesTipos = new Map(tipos.items.map((t) => [t.id, t.name]));
  const erro = lista.error?.message ?? tipos.error?.message ?? analitos.error?.message ?? null;

  return (
    <section aria-labelledby="titulo-exames" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-exames" className="text-2xl font-semibold tracking-tight">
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

      {edicao !== null && tipos.isSuccess && analitos.isSuccess && (
        <ExamForm
          key={edicao.id ?? 'novo'}
          edicao={edicao}
          tipos={tipos.items}
          analitos={analitos.items}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={erro} />

      <table aria-labelledby="titulo-exames" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.code}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.name}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.sampleType}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.turnaroundColumn}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.analytesCount}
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
          {exames.map((e) => (
            <tr key={e.id} className="border-b">
              <td className="py-2">{e.code}</td>
              <td className="py-2">{e.name}</td>
              <td className="py-2">{nomesTipos.get(e.sampleTypeId) ?? '—'}</td>
              <td className="num py-2">{e.turnaroundHours} h</td>
              <td className="num py-2">{e.analytes.length}</td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {e.isActive ? m.active : m.inactive}
                </span>
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={m.edit(e.name)}
                    onClick={() => {
                      setEdicao(e);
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

      {lista.isSuccess && exames.length === 0 && (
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

function ExamForm({
  edicao,
  tipos,
  analitos,
  onDone,
}: {
  readonly edicao: Edicao;
  readonly tipos: readonly {
    readonly id: string;
    readonly name: string;
    readonly isActive: boolean;
  }[];
  readonly analitos: readonly {
    readonly id: string;
    readonly name: string;
    readonly isActive: boolean;
  }[];
  readonly onDone: () => void;
}) {
  const salvar = useSaveExam();
  const nova = edicao.id === null;
  const atual: ComposicaoAtual = nova ? [] : edicao.analytes;
  const { register, handleSubmit, formState } = useForm<
    ExamFormValues,
    unknown,
    CreateExamRequest | UpdateExamRequest
  >({
    resolver: zodResolver(nova ? createExamFormSchema(atual) : updateExamFormSchema(atual)),
    defaultValues: nova
      ? {
          code: '',
          name: '',
          sampleTypeId: '',
          turnaroundHours: '',
          urgentFactor: '1',
          isNotifiable: false,
          isActive: true,
          analyteIds: [],
        }
      : {
          code: edicao.code,
          name: edicao.name,
          sampleTypeId: edicao.sampleTypeId,
          turnaroundHours: String(edicao.turnaroundHours),
          urgentFactor: decimalPtBr(edicao.urgentFactor),
          isNotifiable: edicao.isNotifiable,
          isActive: edicao.isActive,
          analyteIds: edicao.analytes.map((a) => a.analyteId),
        },
  });

  const enviar = async (body: CreateExamRequest | UpdateExamRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createExamRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-exame"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-exame" className="text-lg font-medium">
        {nova ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      <Field label={m.code} error={formState.errors.code?.message} {...register('code')} />
      <Field label={m.name} error={formState.errors.name?.message} {...register('name')} />
      <SelectField
        label={m.sampleType}
        placeholder={m.selecione}
        options={tipos.map((t) => ({
          value: t.id,
          label: t.isActive ? t.name : `${t.name} (${m.inactiveTag})`,
        }))}
        error={formState.errors.sampleTypeId?.message}
        {...register('sampleTypeId')}
      />
      <Field
        type="number"
        label={m.turnaround}
        error={formState.errors.turnaroundHours?.message}
        {...register('turnaroundHours')}
      />
      <Field
        label={m.urgentFactor}
        inputMode="decimal"
        error={formState.errors.urgentFactor?.message}
        {...register('urgentFactor')}
      />
      <CheckboxField label={m.notifiable} {...register('isNotifiable')} />
      {!nova && <CheckboxField label={m.active} {...register('isActive')} />}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{m.analytes}</legend>
        {analitos.map((a) => (
          <CheckboxField
            key={a.id}
            label={a.isActive ? a.name : `${a.name} (${m.inactiveTag})`}
            value={a.id}
            {...register('analyteIds')}
          />
        ))}
        {formState.errors.analyteIds?.message && (
          <p className="text-sm text-destructive">{formState.errors.analyteIds.message}</p>
        )}
      </fieldset>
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
