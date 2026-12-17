import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createSpeciesRequestSchema,
  type CreateSpeciesRequest,
  type SpeciesView,
  type UpdateSpeciesRequest,
} from '@taxon/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FormError } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useSaveSpecies, useSpeciesList } from './api';
import { speciesMessages as m } from './messages';
import {
  createSpeciesFormSchema,
  updateSpeciesFormSchema,
  type SpeciesFormValues,
} from './schemas';

type Edicao = { readonly id: null } | SpeciesView;

/**
 * Tela modelo de cadastro (PLANEJAMENTO §15): lista paginada por cursor, formulário com o
 * schema do shared e ações só para quem tem a permissão (a segurança é do backend).
 */
export function SpeciesPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'catalog.manage', {});
  const lista = useSpeciesList();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const especies = lista.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section aria-labelledby="titulo-especies" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-especies" className="text-2xl font-semibold tracking-tight">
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
        <SpeciesForm
          key={edicao.id ?? 'nova'}
          edicao={edicao}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-especies" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.commonName}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.scientificName}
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
          {especies.map((s) => (
            <tr key={s.id} className="border-b">
              <td className="py-2">{s.commonName}</td>
              <td className="py-2 italic">{s.scientificName ?? '—'}</td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {s.isActive ? m.active : m.inactive}
                </span>
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={m.edit(s.commonName)}
                    onClick={() => {
                      setEdicao(s);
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

      {lista.isSuccess && especies.length === 0 && (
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

function SpeciesForm({ edicao, onDone }: { readonly edicao: Edicao; readonly onDone: () => void }) {
  const salvar = useSaveSpecies();
  const nova = edicao.id === null;
  const { register, handleSubmit, formState } = useForm<
    SpeciesFormValues,
    unknown,
    CreateSpeciesRequest | UpdateSpeciesRequest
  >({
    resolver: zodResolver(nova ? createSpeciesFormSchema : updateSpeciesFormSchema),
    defaultValues: nova
      ? { commonName: '', scientificName: '', isActive: true }
      : {
          commonName: edicao.commonName,
          scientificName: edicao.scientificName ?? '',
          isActive: edicao.isActive,
        },
  });

  const enviar = async (body: CreateSpeciesRequest | UpdateSpeciesRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createSpeciesRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-especie"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-especie" className="text-lg font-medium">
        {nova ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      <Field
        label={m.commonName}
        error={formState.errors.commonName?.message}
        {...register('commonName')}
      />
      <Field
        label={m.scientificName}
        error={formState.errors.scientificName?.message}
        {...register('scientificName')}
      />
      {!nova && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" {...register('isActive')} />
          {m.active}
        </label>
      )}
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
