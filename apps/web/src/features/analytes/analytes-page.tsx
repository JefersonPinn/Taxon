import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  createAnalyteRequestSchema,
  RESULT_TYPES,
  type AnalyteView,
  type CreateAnalyteRequest,
  type UpdateAnalyteRequest,
} from '@taxon/shared';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useAnalyteList, useSaveAnalyte } from './api';
import { analytesMessages as m } from './messages';
import {
  createAnalyteFormSchema,
  formulaFeedback,
  updateAnalyteFormSchema,
  type AnalyteFormValues,
} from './schemas';

type Edicao = { readonly id: null } | AnalyteView;

export function AnalytesPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'catalog.manage', {});
  const lista = useAnalyteList();
  const [edicao, setEdicao] = useState<Edicao | null>(null);

  return (
    <section aria-labelledby="titulo-analitos" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-analitos" className="text-2xl font-semibold tracking-tight">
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
        <AnalyteForm
          key={edicao.id ?? 'novo'}
          edicao={edicao}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-analitos" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.code}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.name}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.resultType}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.unit}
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
          {lista.items.map((a) => (
            <tr key={a.id} className="border-b">
              <td className="py-2 font-mono">{a.code}</td>
              <td className="py-2">{a.name}</td>
              <td className="py-2">{m.resultTypes[a.resultType]}</td>
              <td className="py-2">{a.unit ?? '—'}</td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {a.isActive ? m.active : m.inactive}
                </span>
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={m.edit(a.code)}
                    onClick={() => {
                      setEdicao(a);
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

const OPCAO_VAZIA = { label: '', isNormal: false };

function valoresIniciais(edicao: Edicao): AnalyteFormValues {
  if (edicao.id === null) {
    return {
      code: '',
      name: '',
      resultType: 'NUMERIC',
      methodology: '',
      isNotifiable: false,
      isActive: true,
      unit: '',
      decimals: '2',
      formula: '',
      qualitativeOptions: [OPCAO_VAZIA],
    };
  }
  return {
    code: edicao.code,
    name: edicao.name,
    resultType: edicao.resultType,
    methodology: edicao.methodology ?? '',
    isNotifiable: edicao.isNotifiable,
    isActive: edicao.isActive,
    unit: edicao.unit ?? '',
    decimals: String(edicao.decimals),
    formula: edicao.formula ?? '',
    qualitativeOptions:
      edicao.qualitativeOptions === null ? [OPCAO_VAZIA] : [...edicao.qualitativeOptions],
  };
}

function AnalyteForm({ edicao, onDone }: { readonly edicao: Edicao; readonly onDone: () => void }) {
  const salvar = useSaveAnalyte();
  const novo = edicao.id === null;
  const { register, handleSubmit, formState, control } = useForm<
    AnalyteFormValues,
    unknown,
    CreateAnalyteRequest | UpdateAnalyteRequest
  >({
    resolver: zodResolver(
      edicao.id === null
        ? createAnalyteFormSchema
        : updateAnalyteFormSchema(edicao.code, edicao.resultType),
    ),
    defaultValues: valoresIniciais(edicao),
  });
  const opcoes = useFieldArray({ control, name: 'qualitativeOptions' });
  const [tipo, codigoDigitado, formula] = useWatch({
    control,
    name: ['resultType', 'code', 'formula'],
  });
  const retornoFormula = formulaFeedback(
    edicao.id === null ? codigoDigitado : edicao.code,
    formula,
  );
  const erros = formState.errors;

  const enviar = async (body: CreateAnalyteRequest | UpdateAnalyteRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createAnalyteRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-analito"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-analito" className="text-lg font-medium">
        {novo ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      {edicao.id === null ? (
        <>
          <SelectField
            label={m.resultType}
            options={RESULT_TYPES.map((t) => ({ value: t, label: m.resultTypes[t] }))}
            {...register('resultType')}
          />
          <Field label={m.code} error={erros.code?.message} {...register('code')} />
        </>
      ) : (
        <p className="font-mono text-sm">
          {edicao.code} · {m.resultTypes[edicao.resultType]}
        </p>
      )}
      <Field label={m.name} error={erros.name?.message} {...register('name')} />

      {(tipo === 'NUMERIC' || tipo === 'CALCULATED') && (
        <div className="flex gap-4">
          <Field label={m.unit} error={erros.unit?.message} {...register('unit')} />
          <Field
            label={m.decimals}
            type="number"
            min={0}
            max={6}
            inputMode="numeric"
            className="num w-24"
            error={erros.decimals?.message}
            {...register('decimals')}
          />
        </div>
      )}

      {tipo === 'CALCULATED' && (
        <div className="flex flex-col gap-1">
          <Field
            label={m.formula}
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
            error={erros.formula?.message}
            {...register('formula')}
          />
          <p
            role="status"
            className={
              retornoFormula.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'
            }
          >
            {retornoFormula.message}
          </p>
        </div>
      )}

      {tipo === 'QUALITATIVE' && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{m.options}</legend>
          {opcoes.fields.map((campo, i) => (
            <div key={campo.id} className="flex items-end gap-2">
              <Field
                label={m.option(i + 1)}
                error={erros.qualitativeOptions?.[i]?.label?.message}
                {...register(
                  `qualitativeOptions.${String(i)}.label` as `qualitativeOptions.${number}.label`,
                )}
              />
              <label className="flex h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  aria-label={m.optionIsNormal(i + 1)}
                  {...register(
                    `qualitativeOptions.${String(i)}.isNormal` as `qualitativeOptions.${number}.isNormal`,
                  )}
                />
                <span aria-hidden>{m.normal}</span>
              </label>
              {opcoes.fields.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={m.removeOption(i + 1)}
                  onClick={() => {
                    opcoes.remove(i);
                  }}
                >
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              )}
            </div>
          ))}
          <FormError message={erros.qualitativeOptions?.message ?? null} />
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => {
              opcoes.append(OPCAO_VAZIA);
            }}
          >
            <Plus aria-hidden className="size-4" />
            {m.addOption}
          </Button>
        </fieldset>
      )}

      <Field
        label={m.methodology}
        error={erros.methodology?.message}
        {...register('methodology')}
      />
      <CheckboxField label={m.isNotifiable} {...register('isNotifiable')} />
      {!novo && <CheckboxField label={m.active} {...register('isActive')} />}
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
