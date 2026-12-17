import { zodResolver } from '@hookform/resolvers/zod';
import {
  createPriceTableRequestSchema,
  type CreatePriceTableRequest,
  type PriceTableView,
  type SetPriceRequest,
  type UpdatePriceTableRequest,
} from '@taxon/shared';
import { Ban, Pencil, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError, SelectField } from '@/components/ui/field';
import { useAllExams } from '@/lib/api/lookups';
import { formatBrl } from '@/lib/format';
import {
  useClosePrice,
  usePriceItems,
  usePriceTableList,
  useSavePriceTable,
  useSetPrice,
} from './api';
import { priceTablesMessages as m } from './messages';
import {
  createPriceTableFormSchema,
  setPriceFormSchema,
  updatePriceTableFormSchema,
  type PriceFormValues,
  type PriceTableFormValues,
} from './schemas';

type Edicao = { readonly id: null } | PriceTableView;

/**
 * Tabelas de preço (PLANEJAMENTO §15). A rota inteira exige `price_table.manage`. Preço não é
 * editado: definir um novo encerra o vigente do exame, e o histórico fica na tabela.
 */
export function PriceTablesPage() {
  const lista = usePriceTableList();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [precosDe, setPrecosDe] = useState<string | null>(null);
  const aberta = lista.items.find((t) => t.id === precosDe);

  return (
    <section aria-labelledby="titulo-tabelas" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-tabelas" className="text-2xl font-semibold tracking-tight">
          {m.title}
        </h1>
        {edicao === null && (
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
        <PriceTableForm
          key={edicao.id ?? 'nova'}
          edicao={edicao}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-tabelas" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.name}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.default}
            </th>
            <th scope="col" className="py-2 font-medium">
              <span className="sr-only">{m.actions}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lista.items.map((t) => (
            <tr key={t.id} className="border-b">
              <td className="py-2">{t.name}</td>
              <td className="py-2">
                {t.isDefault ? (
                  <span className="rounded-md border px-2 py-0.5 text-xs">{m.default}</span>
                ) : (
                  '—'
                )}
              </td>
              <td className="flex justify-end gap-1 py-2">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={precosDe === t.id}
                  onClick={() => {
                    setPrecosDe(precosDe === t.id ? null : t.id);
                  }}
                >
                  {m.pricesOf(t.name)}
                </Button>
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

      {aberta !== undefined && <PricesSection key={aberta.id} tabela={aberta} />}
    </section>
  );
}

function PriceTableForm({
  edicao,
  onDone,
}: {
  readonly edicao: Edicao;
  readonly onDone: () => void;
}) {
  const salvar = useSavePriceTable();
  const nova = edicao.id === null;
  const { register, handleSubmit, formState } = useForm<
    PriceTableFormValues,
    unknown,
    CreatePriceTableRequest | UpdatePriceTableRequest
  >({
    resolver: zodResolver(nova ? createPriceTableFormSchema : updatePriceTableFormSchema),
    defaultValues: nova
      ? { name: '', isDefault: false }
      : { name: edicao.name, isDefault: edicao.isDefault },
  });

  const enviar = async (body: CreatePriceTableRequest | UpdatePriceTableRequest) => {
    await salvar.mutateAsync(
      edicao.id === null
        ? { id: null, body: createPriceTableRequestSchema.parse(body) }
        : { id: edicao.id, body },
    );
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-tabela"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-tabela" className="text-lg font-medium">
        {nova ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      <Field label={m.name} error={formState.errors.name?.message} {...register('name')} />
      <CheckboxField label={m.isDefault} {...register('isDefault')} />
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

function PricesSection({ tabela }: { readonly tabela: PriceTableView }) {
  const titulo = useId();
  const dica = useId();
  const [soVigentes, setSoVigentes] = useState(true);
  const itens = usePriceItems(tabela.id, soVigentes);
  const exames = useAllExams();
  const definir = useSetPrice(tabela.id);
  const encerrar = useClosePrice(tabela.id);
  const [encerrando, setEncerrando] = useState<string | null>(null);
  const nomeExame = (examId: string) =>
    exames.items.find((e) => e.id === examId)?.name ?? m.unknown;
  const { register, handleSubmit, formState, reset } = useForm<
    PriceFormValues,
    unknown,
    SetPriceRequest
  >({ resolver: zodResolver(setPriceFormSchema), defaultValues: { examId: '', price: '' } });

  const enviar = async (body: SetPriceRequest) => {
    await definir.mutateAsync(body);
    reset();
  };

  return (
    <section aria-labelledby={titulo} className="flex flex-col gap-3 rounded-md border p-4">
      <h2 id={titulo} className="text-lg font-medium">
        {m.pricesOf(tabela.name)}
      </h2>
      <FormError
        message={itens.error?.message ?? encerrar.error?.message ?? exames.error?.message ?? null}
      />

      {exames.isSuccess && (
        <form
          noValidate
          aria-label={m.setPrice}
          className="flex flex-col gap-3"
          onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
        >
          <p className="text-sm text-muted-foreground">{m.validityNotice}</p>
          <FormError message={definir.error?.message ?? null} />
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              label={m.exam}
              placeholder={m.choose}
              options={exames.items
                .filter((e) => e.isActive)
                .map((e) => ({ value: e.id, label: `${e.code} — ${e.name}` }))}
              error={formState.errors.examId?.message}
              {...register('examId')}
            />
            <Field
              label={m.priceInput}
              inputMode="decimal"
              className="num w-32"
              aria-describedby={formState.errors.price === undefined ? dica : undefined}
              error={formState.errors.price?.message}
              {...register('price')}
            />
            <Button type="submit" disabled={formState.isSubmitting}>
              {m.setPrice}
            </Button>
          </div>
          <p id={dica} className="text-xs text-muted-foreground">
            {m.priceHint}
          </p>
        </form>
      )}

      <CheckboxField
        label={m.onlyCurrent}
        checked={soVigentes}
        onChange={(e) => {
          setSoVigentes(e.target.checked);
        }}
      />

      <table aria-labelledby={titulo} className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.exam}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.price}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.validity}
            </th>
            <th scope="col" className="py-2 font-medium">
              <span className="sr-only">{m.actions}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {itens.items.map((i) => {
            const vigente = i.validTo === null;
            return (
              <tr key={i.id} className="border-b">
                <td className="py-2">{nomeExame(i.examId)}</td>
                <td className="py-2">
                  <span className="num">{formatBrl(i.price)}</span>
                </td>
                <td className="py-2">
                  <span className="rounded-md border px-2 py-0.5 text-xs">
                    {vigente ? m.current : m.closed}
                  </span>
                </td>
                <td className="flex justify-end gap-1 py-2">
                  {vigente &&
                    (encerrando === i.id ? (
                      <>
                        <Button
                          size="sm"
                          disabled={encerrar.isPending}
                          onClick={() => {
                            encerrar.mutate(i.id, {
                              onSuccess: () => {
                                setEncerrando(null);
                              },
                            });
                          }}
                        >
                          {m.confirmClose}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEncerrando(null);
                          }}
                        >
                          {m.back}
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={m.closePrice(nomeExame(i.examId))}
                        onClick={() => {
                          setEncerrando(i.id);
                        }}
                      >
                        <Ban aria-hidden className="size-4" />
                      </Button>
                    ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {itens.isSuccess && itens.items.length === 0 && (
        <p className="text-sm text-muted-foreground">{m.noPrices}</p>
      )}
      {itens.hasNextPage && (
        <Button
          variant="outline"
          className="self-start"
          disabled={itens.isFetchingNextPage}
          onClick={() => void itens.fetchNextPage()}
        >
          {m.loadMore}
        </Button>
      )}
    </section>
  );
}
