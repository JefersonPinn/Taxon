import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createSampleTypeRequestSchema,
  type CreateSampleTypeRequest,
  type SampleTypeView,
  type UpdateSampleTypeRequest,
} from '@taxon/shared';
import { Pencil, Plus } from 'lucide-react';
import { useId, useState, type ComponentProps } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useSampleTypesList, useSaveSampleType } from './api';
import { sampleTypeMessages as m } from './messages';
import {
  createSampleTypeFormSchema,
  updateSampleTypeFormSchema,
  type SampleTypeFormValues,
} from './schemas';

type Edicao = { readonly id: null } | SampleTypeView;

/**
 * Cadastro de tipos de amostra (PLANEJAMENTO §7.3): lista paginada por cursor, formulário com o
 * schema do shared e ações só para quem tem `catalog.manage` (a segurança é do backend).
 */
export function SampleTypesPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'catalog.manage', {});
  const lista = useSampleTypesList();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const tipos = lista.items;

  return (
    <section aria-labelledby="titulo-tipos-amostra" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-tipos-amostra" className="text-2xl font-semibold tracking-tight">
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
        <SampleTypeForm
          key={edicao.id ?? 'novo'}
          edicao={edicao}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-tipos-amostra" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.name}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.container}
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
          {tipos.map((t) => (
            <tr key={t.id} className="border-b">
              <td className="py-2">{t.name}</td>
              <td className="py-2">{t.container ?? '—'}</td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {t.isActive ? m.active : m.inactive}
                </span>
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={m.edit(t.name)}
                    onClick={() => {
                      setEdicao(t);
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

      {lista.isSuccess && tipos.length === 0 && (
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

/** Textarea com label ligado, como o `Field` (o componente comum só cobre `input`). */
function TextAreaField({
  label,
  error,
  ...props
}: ComponentProps<'textarea'> & { readonly label: string; readonly error?: string | undefined }) {
  const id = useId();
  const erroId = `${id}-erro`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : erroId}
        className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:border-destructive"
        {...props}
      />
      {error === undefined ? null : (
        <p id={erroId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function SampleTypeForm({
  edicao,
  onDone,
}: {
  readonly edicao: Edicao;
  readonly onDone: () => void;
}) {
  const salvar = useSaveSampleType();
  const nova = edicao.id === null;
  const { register, handleSubmit, formState } = useForm<
    SampleTypeFormValues,
    unknown,
    CreateSampleTypeRequest | UpdateSampleTypeRequest
  >({
    resolver: zodResolver(nova ? createSampleTypeFormSchema : updateSampleTypeFormSchema),
    defaultValues: nova
      ? { name: '', container: '', instructions: '', isActive: true }
      : {
          name: edicao.name,
          container: edicao.container ?? '',
          instructions: edicao.instructions ?? '',
          isActive: edicao.isActive,
        },
  });

  const enviar = async (body: CreateSampleTypeRequest | UpdateSampleTypeRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createSampleTypeRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-tipo-amostra"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-tipo-amostra" className="text-lg font-medium">
        {nova ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      <Field label={m.name} error={formState.errors.name?.message} {...register('name')} />
      <Field
        label={m.container}
        error={formState.errors.container?.message}
        {...register('container')}
      />
      <TextAreaField
        label={m.instructions}
        error={formState.errors.instructions?.message}
        {...register('instructions')}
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
