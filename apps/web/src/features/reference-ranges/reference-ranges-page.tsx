import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  RANGE_SEXES,
  type CreateReferenceRangeRequest,
  type ReferenceRangeView,
} from '@taxon/shared';
import { CopyPlus, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { decimalPtBr } from '@/lib/format';
import { useAllAnalytes, useAllSpecies } from '@/lib/api/lookups';
import { useCreateRange, useRangeList, type RangeFilters } from './api';
import { rangesMessages as m } from './messages';
import {
  createRangeFormSchema,
  RANGE_FORM_EMPTY,
  rangeFormFrom,
  type RangeFormValues,
} from './schemas';

interface Opcao {
  readonly value: string;
  readonly label: string;
}

function useOpcoes() {
  const analitos = useAllAnalytes();
  const especies = useAllSpecies();
  const analitosComFaixa = analitos.items.filter(
    (a) => a.resultType === 'NUMERIC' || a.resultType === 'CALCULATED',
  );
  return {
    analitos: analitosComFaixa.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
    especies: especies.items.map((s) => ({ value: s.id, label: s.commonName })),
    nomeAnalito: (id: string) => analitos.items.find((a) => a.id === id)?.name ?? m.unknown,
    nomeEspecie: (id: string) => especies.items.find((s) => s.id === id)?.commonName ?? m.unknown,
    prontas: analitos.isSuccess && especies.isSuccess,
  };
}

function idade(f: ReferenceRangeView): string {
  const { minAgeMonths: min, maxAgeMonths: max } = f;
  if (min === null && max === null) return m.anyAge;
  if (max === null) return m.ageFrom(min ?? 0);
  if (min === null) return m.ageBelow(max);
  return m.ageBetween(min, max);
}

const Limite = ({ valor }: { readonly valor: string | null }) =>
  valor === null ? '—' : <span className="num">{decimalPtBr(valor)}</span>;

/**
 * Faixas de referência (PLANEJAMENTO §9 e §15): não há edição. Alterar é cadastrar a nova
 * faixa, que passa a valer agora e encerra as vigentes que substitui (RN-RANGE-10).
 */
export function ReferenceRangesPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'reference_range.manage', {});
  const opcoes = useOpcoes();
  const [filtros, setFiltros] = useState<RangeFilters>({
    analyteId: '',
    speciesId: '',
    onlyCurrent: true,
  });
  const lista = useRangeList(filtros);
  const [inicial, setInicial] = useState<{
    readonly chave: string;
    readonly valores: RangeFormValues;
  } | null>(null);

  return (
    <section aria-labelledby="titulo-faixas" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-faixas" className="text-2xl font-semibold tracking-tight">
          {m.title}
        </h1>
        {podeGerenciar && inicial === null && (
          <Button
            onClick={() => {
              setInicial({ chave: 'nova', valores: RANGE_FORM_EMPTY });
            }}
          >
            <Plus aria-hidden className="size-4" />
            {m.create}
          </Button>
        )}
      </header>

      {inicial !== null && opcoes.prontas && (
        <RangeForm
          key={inicial.chave}
          inicial={inicial.valores}
          analitos={opcoes.analitos}
          especies={opcoes.especies}
          onDone={() => {
            setInicial(null);
          }}
        />
      )}

      <div className="flex flex-wrap items-end gap-4">
        <SelectField
          label={m.filterAnalyte}
          placeholder={m.all}
          options={opcoes.analitos}
          value={filtros.analyteId}
          onChange={(e) => {
            setFiltros({ ...filtros, analyteId: e.target.value });
          }}
        />
        <SelectField
          label={m.filterSpecies}
          placeholder={m.all}
          options={opcoes.especies}
          value={filtros.speciesId}
          onChange={(e) => {
            setFiltros({ ...filtros, speciesId: e.target.value });
          }}
        />
        <CheckboxField
          label={m.onlyCurrent}
          className="h-9"
          checked={filtros.onlyCurrent}
          onChange={(e) => {
            setFiltros({ ...filtros, onlyCurrent: e.target.checked });
          }}
        />
      </div>

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-faixas" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            {[
              m.analyte,
              m.species,
              m.sex,
              m.age,
              m.criticalMin,
              m.optimalMin,
              m.optimalMax,
              m.criticalMax,
              m.referenceText,
              m.validity,
            ].map((t) => (
              <th key={t} scope="col" className="py-2 pr-2 font-medium">
                {t}
              </th>
            ))}
            {podeGerenciar && (
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">{m.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {lista.items.map((f) => {
            const vigente = f.validTo === null;
            return (
              <tr key={f.id} className="border-b">
                <td className="py-2 pr-2">{opcoes.nomeAnalito(f.analyteId)}</td>
                <td className="py-2 pr-2">{opcoes.nomeEspecie(f.speciesId)}</td>
                <td className="py-2 pr-2">{m.sexes[f.sex]}</td>
                <td className="py-2 pr-2">{idade(f)}</td>
                <td className="py-2 pr-2">
                  <Limite valor={f.criticalMin} />
                </td>
                <td className="py-2 pr-2">
                  <Limite valor={f.optimalMin} />
                </td>
                <td className="py-2 pr-2">
                  <Limite valor={f.optimalMax} />
                </td>
                <td className="py-2 pr-2">
                  <Limite valor={f.criticalMax} />
                </td>
                <td className="py-2 pr-2">{f.referenceText ?? '—'}</td>
                <td className="py-2 pr-2">
                  <span className="rounded-md border px-2 py-0.5 text-xs">
                    {vigente ? m.current : m.closed}
                  </span>
                </td>
                {podeGerenciar && (
                  <td className="py-2 text-right">
                    {vigente && inicial === null && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={m.newVersion(
                          opcoes.nomeAnalito(f.analyteId),
                          opcoes.nomeEspecie(f.speciesId),
                          m.sexes[f.sex],
                        )}
                        onClick={() => {
                          setInicial({ chave: f.id, valores: rangeFormFrom(f) });
                        }}
                      >
                        <CopyPlus aria-hidden className="size-4" />
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {lista.isSuccess && lista.items.length === 0 && (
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

function RangeForm({
  inicial,
  analitos,
  especies,
  onDone,
}: {
  readonly inicial: RangeFormValues;
  readonly analitos: readonly Opcao[];
  readonly especies: readonly Opcao[];
  readonly onDone: () => void;
}) {
  const criar = useCreateRange();
  const { register, handleSubmit, formState } = useForm<
    RangeFormValues,
    unknown,
    CreateReferenceRangeRequest
  >({ resolver: zodResolver(createRangeFormSchema), defaultValues: inicial });
  const erros = formState.errors;

  const enviar = async (body: CreateReferenceRangeRequest) => {
    await criar.mutateAsync(body);
    onDone();
  };

  const limite = (nome: 'criticalMin' | 'optimalMin' | 'optimalMax' | 'criticalMax') => (
    <Field
      label={m[nome]}
      inputMode="decimal"
      className="num w-32"
      error={erros[nome]?.message}
      {...register(nome)}
    />
  );

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-faixa"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-faixa" className="text-lg font-medium">
        {m.create}
      </h2>
      <p className="text-sm text-muted-foreground">{m.validityNotice}</p>
      <FormError message={criar.error?.message ?? null} />
      <div className="flex flex-wrap gap-4">
        <SelectField
          label={m.analyte}
          placeholder={m.select}
          options={analitos}
          error={erros.analyteId?.message}
          {...register('analyteId')}
        />
        <SelectField
          label={m.species}
          placeholder={m.select}
          options={especies}
          error={erros.speciesId?.message}
          {...register('speciesId')}
        />
        <SelectField
          label={m.sex}
          options={RANGE_SEXES.map((s) => ({ value: s, label: m.sexes[s] }))}
          {...register('sex')}
        />
      </div>
      <div className="flex flex-wrap gap-4">
        <Field
          label={m.minAge}
          type="number"
          min={0}
          inputMode="numeric"
          className="num w-32"
          error={erros.minAgeMonths?.message}
          {...register('minAgeMonths')}
        />
        <Field
          label={m.maxAge}
          type="number"
          min={1}
          inputMode="numeric"
          className="num w-32"
          error={erros.maxAgeMonths?.message}
          {...register('maxAgeMonths')}
        />
      </div>
      <div className="flex flex-wrap gap-4">
        {limite('criticalMin')}
        {limite('optimalMin')}
        {limite('optimalMax')}
        {limite('criticalMax')}
      </div>
      <Field
        label={m.referenceText}
        error={erros.referenceText?.message}
        {...register('referenceText')}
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
