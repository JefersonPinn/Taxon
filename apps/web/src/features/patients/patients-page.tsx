import { useAllClinics, useAllSpecies, useAllTutors } from '@/lib/api/lookups';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createPatientRequestSchema,
  PATIENT_SEXES,
  updatePatientRequestSchema,
  type ClinicView,
  type PatientView,
  type SpeciesView,
  type TutorView,
} from '@taxon/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { formatIsoDate } from '@/lib/format';
import { usePatientsList, useSavePatient } from './api';
import { patientsMessages as m, sexLabels } from './messages';
import {
  createPatientFormSchema,
  updatePatientFormSchema,
  type CreatePatientBody,
  type PatientFormValues,
  type UpdatePatientBody,
} from './schemas';

type Edicao = { readonly id: null } | PatientView;

/**
 * Cadastro de pacientes (PLANEJAMENTO §4.1 e §7.4): lista paginada por cursor, formulário com
 * os schemas do shared e ações só para quem tem `patient.write` (a segurança é do backend).
 */
export function PatientsPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'patient.write', {});
  const podeClinica = can(grants, 'clinic.manage', {});
  const lista = usePatientsList();
  const especies = useAllSpecies();
  const tutores = useAllTutors();
  const clinicas = useAllClinics(podeClinica);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const pacientes = lista.items;
  const listaEspecies = especies.data ?? [];
  const listaTutores = tutores.data ?? [];
  const listaClinicas = clinicas.data ?? [];

  const especiePorId = new Map(listaEspecies.map((e) => [e.id, e] as const));
  const tutorPorId = new Map(listaTutores.map((t) => [t.id, t] as const));
  const formularioPronto =
    especies.isSuccess && tutores.isSuccess && (!podeClinica || clinicas.isSuccess);
  const erroOpcoes = especies.error ?? tutores.error ?? clinicas.error ?? null;

  return (
    <section aria-labelledby="titulo-pacientes" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-pacientes" className="text-2xl font-semibold tracking-tight">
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

      {edicao !== null && formularioPronto && (
        <PatientForm
          key={edicao.id ?? 'novo'}
          edicao={edicao}
          especies={listaEspecies}
          tutores={listaTutores}
          clinicas={listaClinicas}
          mostraClinica={edicao.id === null && podeClinica}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}
      {edicao !== null &&
        !formularioPronto &&
        (erroOpcoes === null ? (
          <p className="text-sm text-muted-foreground">{m.loading}</p>
        ) : (
          <FormError message={erroOpcoes.message} />
        ))}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-pacientes" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.name}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.species}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.tutor}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.sex}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.birthDate}
            </th>
            {podeGerenciar && (
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">{m.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {pacientes.map((p) => (
            <tr key={p.id} className="border-b">
              <td className="py-2">{p.name}</td>
              <td className="py-2">{especiePorId.get(p.speciesId)?.commonName ?? m.noValue}</td>
              <td className="py-2">
                {p.tutorId === null ? m.noValue : (tutorPorId.get(p.tutorId)?.name ?? m.noValue)}
              </td>
              <td className="py-2">{sexLabels[p.sex]}</td>
              <td className="py-2">
                {p.birthDate === null ? (
                  m.noValue
                ) : (
                  <span className="num">{formatIsoDate(p.birthDate)}</span>
                )}
                {p.birthDate !== null && p.birthDateIsEstimated && ` ${m.estimated}`}
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={m.edit(p.name)}
                    onClick={() => {
                      setEdicao(p);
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

      {lista.isSuccess && pacientes.length === 0 && (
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

function PatientForm({
  edicao,
  especies,
  tutores,
  clinicas,
  mostraClinica,
  onDone,
}: {
  readonly edicao: Edicao;
  readonly especies: readonly SpeciesView[];
  readonly tutores: readonly TutorView[];
  readonly clinicas: readonly ClinicView[];
  readonly mostraClinica: boolean;
  readonly onDone: () => void;
}) {
  const salvar = useSavePatient();
  const nova = edicao.id === null;
  const especieAtual = nova ? null : edicao.speciesId;
  const especiesDisponiveis = especies.filter((e) => e.isActive || e.id === especieAtual);

  const { register, handleSubmit, formState } = useForm<
    PatientFormValues,
    unknown,
    CreatePatientBody | UpdatePatientBody
  >({
    resolver: zodResolver(nova ? createPatientFormSchema : updatePatientFormSchema),
    defaultValues: nova
      ? {
          ...(mostraClinica ? { clinicId: '' } : {}),
          name: '',
          speciesId: '',
          tutorId: '',
          breed: '',
          sex: 'UNKNOWN',
          neutered: '',
          birthDate: '',
          birthDateIsEstimated: false,
          microchip: '',
        }
      : {
          name: edicao.name,
          speciesId: edicao.speciesId,
          tutorId: edicao.tutorId ?? '',
          breed: edicao.breed ?? '',
          sex: edicao.sex,
          neutered: edicao.neutered === null ? '' : edicao.neutered ? 'true' : 'false',
          birthDate: edicao.birthDate ?? '',
          birthDateIsEstimated: edicao.birthDateIsEstimated,
          microchip: edicao.microchip ?? '',
        },
  });

  const enviar = async (body: CreatePatientBody | UpdatePatientBody) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createPatientRequestSchema.parse(body) }
        : { id: edicao.id, body: updatePatientRequestSchema.parse(body) },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-paciente"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-paciente" className="text-lg font-medium">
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
      <SelectField
        label={m.species}
        placeholder={m.selectSpecies}
        options={especiesDisponiveis.map((e) => ({ value: e.id, label: e.commonName }))}
        error={formState.errors.speciesId?.message}
        {...register('speciesId')}
      />
      <SelectField
        label={m.tutor}
        placeholder={m.noTutor}
        options={tutores.map((t) => ({ value: t.id, label: t.name }))}
        error={formState.errors.tutorId?.message}
        {...register('tutorId')}
      />
      <SelectField
        label={m.sex}
        options={PATIENT_SEXES.map((s) => ({ value: s, label: sexLabels[s] }))}
        error={formState.errors.sex?.message}
        {...register('sex')}
      />
      <Field label={m.breed} error={formState.errors.breed?.message} {...register('breed')} />
      <Field
        type="date"
        label={m.birthDate}
        error={formState.errors.birthDate?.message}
        {...register('birthDate')}
      />
      <CheckboxField label={m.birthDateEstimated} {...register('birthDateIsEstimated')} />
      <SelectField
        label={m.neutered}
        options={[
          { value: '', label: m.notInformed },
          { value: 'true', label: m.yes },
          { value: 'false', label: m.no },
        ]}
        {...register('neutered')}
      />
      <Field
        label={m.microchip}
        error={formState.errors.microchip?.message}
        {...register('microchip')}
      />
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
