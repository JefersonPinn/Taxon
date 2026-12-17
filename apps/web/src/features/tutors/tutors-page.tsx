import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createTutorRequestSchema,
  type ClinicView,
  type CreateTutorRequest,
  type TutorView,
  type UpdateTutorRequest,
} from '@taxon/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useAllClinics } from '@/lib/api/lookups';
import { useSaveTutor, useTutorsList } from './api';
import { tutorsMessages as m } from './messages';
import { createTutorFormSchema, updateTutorFormSchema, type TutorFormValues } from './schemas';

type Edicao = { readonly id: null } | TutorView;

/**
 * Cadastro de tutores (PLANEJAMENTO §4.1 e §7.4): lista paginada por cursor, formulário com os
 * schemas do shared e ações só para quem tem `patient.write` (a segurança é do backend).
 */
export function TutorsPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'patient.write', {});
  const podeClinica = can(grants, 'clinic.manage', {});
  const lista = useTutorsList();
  const clinicas = useAllClinics(podeClinica);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const tutores = lista.items;
  const formularioPronto = !podeClinica || clinicas.isSuccess;

  return (
    <section aria-labelledby="titulo-tutores" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-tutores" className="text-2xl font-semibold tracking-tight">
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

      {edicao !== null &&
        (formularioPronto ? (
          <TutorForm
            key={edicao.id ?? 'novo'}
            edicao={edicao}
            clinicas={clinicas.data ?? []}
            mostraClinica={edicao.id === null && podeClinica}
            onDone={() => {
              setEdicao(null);
            }}
          />
        ) : (
          <FormError message={clinicas.error?.message ?? null} />
        ))}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-tutores" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.name}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.phone}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.email}
            </th>
            {podeGerenciar && (
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">{m.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {tutores.map((t) => (
            <tr key={t.id} className="border-b">
              <td className="py-2">{t.name}</td>
              <td className="py-2">{t.phone ?? m.noValue}</td>
              <td className="py-2">{t.email ?? m.noValue}</td>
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

      {lista.isSuccess && tutores.length === 0 && (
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

function TutorForm({
  edicao,
  clinicas,
  mostraClinica,
  onDone,
}: {
  readonly edicao: Edicao;
  readonly clinicas: readonly ClinicView[];
  readonly mostraClinica: boolean;
  readonly onDone: () => void;
}) {
  const salvar = useSaveTutor();
  const nova = edicao.id === null;
  const { register, handleSubmit, formState } = useForm<
    TutorFormValues,
    unknown,
    CreateTutorRequest | UpdateTutorRequest
  >({
    resolver: zodResolver(nova ? createTutorFormSchema : updateTutorFormSchema),
    defaultValues: nova
      ? {
          ...(mostraClinica ? { clinicId: '' } : {}),
          name: '',
          phone: '',
          email: '',
          notes: '',
        }
      : {
          name: edicao.name,
          phone: edicao.phone ?? '',
          email: edicao.email ?? '',
          notes: edicao.notes ?? '',
        },
  });

  const enviar = async (body: CreateTutorRequest | UpdateTutorRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createTutorRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-tutor"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-tutor" className="text-lg font-medium">
        {nova ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      {mostraClinica && (
        <SelectField
          label={m.clinic}
          placeholder={m.selectClinic}
          options={clinicas
            .filter((c) => c.isActive)
            .map((c) => ({ value: c.id, label: c.tradeName }))}
          error={formState.errors.clinicId?.message}
          {...register('clinicId')}
        />
      )}
      <Field label={m.name} error={formState.errors.name?.message} {...register('name')} />
      <Field label={m.phone} error={formState.errors.phone?.message} {...register('phone')} />
      <Field label={m.email} error={formState.errors.email?.message} {...register('email')} />
      <Field label={m.notes} error={formState.errors.notes?.message} {...register('notes')} />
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
