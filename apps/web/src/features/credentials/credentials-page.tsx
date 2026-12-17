import { useAllMembers } from '@/lib/api/lookups';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  BRAZILIAN_STATES,
  can,
  suspendCredentialRequestSchema,
  type CreateCredentialRequest,
  type CredentialView,
  type SuspendCredentialRequest,
  type VerifyCredentialRequest,
} from '@taxon/shared';
import { Ban, BadgeCheck, Plus } from 'lucide-react';
import { useId, useState, type ComponentProps } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { formatIsoDate } from '@/lib/format';
import {
  useCreateCredential,
  useCredentialList,
  useSuspendCredential,
  useVerifyCredential,
} from './api';
import { credentialsMessages as m } from './messages';
import {
  createCredentialFormSchema,
  verifyCredentialFormSchema,
  type CredentialFormValues,
  type VerifyFormValues,
} from './schemas';

type Acao =
  | { readonly tipo: 'nova' }
  | { readonly tipo: 'verificar'; readonly credencial: CredentialView }
  | { readonly tipo: 'suspender'; readonly credencial: CredentialView };

const registro = (c: CredentialView) => `${c.council}/${c.uf} ${c.number}`;

/**
 * Credenciais profissionais (PLANEJAMENTO §4.2): cadastro com `user.manage`; verificar e
 * suspender com `credential.verify`. Ninguém age sobre a própria credencial (RN-PRM-12).
 */
export function CredentialsPage() {
  const { grants, user } = useMe();
  const podeCadastrar = can(grants, 'user.manage', {});
  const podeVerificar = can(grants, 'credential.verify', {});
  const lista = useCredentialList();
  const profissionais = useAllMembers(podeCadastrar);
  const [acao, setAcao] = useState<Acao | null>(null);
  const credenciais = lista.items;
  const nomes = new Map(profissionais.items.map((p) => [p.membershipId, p.name]));
  const erro = lista.error?.message ?? profissionais.error?.message ?? null;

  return (
    <section aria-labelledby="titulo-credenciais" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-credenciais" className="text-2xl font-semibold tracking-tight">
          {m.title}
        </h1>
        {podeCadastrar && acao === null && (
          <Button
            onClick={() => {
              setAcao({ tipo: 'nova' });
            }}
          >
            <Plus aria-hidden className="size-4" />
            {m.create}
          </Button>
        )}
      </header>

      {acao?.tipo === 'nova' && (
        <CredentialForm
          profissionais={profissionais.items}
          onDone={() => {
            setAcao(null);
          }}
        />
      )}
      {acao?.tipo === 'verificar' && (
        <VerifyForm
          credencial={acao.credencial}
          nome={nomes.get(acao.credencial.membershipId) ?? registro(acao.credencial)}
          onDone={() => {
            setAcao(null);
          }}
        />
      )}
      {acao?.tipo === 'suspender' && (
        <SuspendForm
          credencial={acao.credencial}
          nome={nomes.get(acao.credencial.membershipId) ?? registro(acao.credencial)}
          onDone={() => {
            setAcao(null);
          }}
        />
      )}

      <FormError message={erro} />

      <table aria-labelledby="titulo-credenciais" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            {podeCadastrar && (
              <th scope="col" className="py-2 font-medium">
                {m.professional}
              </th>
            )}
            <th scope="col" className="py-2 font-medium">
              {m.registration}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.validUntil}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.status}
            </th>
            {podeVerificar && (
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">{m.actions}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {credenciais.map((c) => {
            const nome = nomes.get(c.membershipId) ?? registro(c);
            const podeAgir = podeVerificar && c.userId !== user.id;
            return (
              <tr key={c.id} className="border-b">
                {podeCadastrar && <td className="py-2">{nomes.get(c.membershipId) ?? '—'}</td>}
                <td className="num py-2">{registro(c)}</td>
                <td className="num py-2">
                  {c.validUntil === null ? m.noValidity : formatIsoDate(c.validUntil)}
                </td>
                <td className="py-2">
                  <span className="rounded-md border px-2 py-0.5 text-xs">
                    {m.statuses[c.status]}
                  </span>
                </td>
                {podeVerificar && (
                  <td className="py-2 text-right">
                    {podeAgir && (
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={m.verifyLabel(nome)}
                          onClick={() => {
                            setAcao({ tipo: 'verificar', credencial: c });
                          }}
                        >
                          <BadgeCheck aria-hidden className="size-4" />
                          {m.verify}
                        </Button>
                        {c.status !== 'SUSPENSA' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={m.suspendLabel(nome)}
                            onClick={() => {
                              setAcao({ tipo: 'suspender', credencial: c });
                            }}
                          >
                            <Ban aria-hidden className="size-4" />
                            {m.suspend}
                          </Button>
                        )}
                      </div>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {lista.isSuccess && credenciais.length === 0 && (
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

function CredentialForm({
  profissionais,
  onDone,
}: {
  readonly profissionais: readonly {
    readonly membershipId: string;
    readonly name: string;
    readonly status: string;
  }[];
  readonly onDone: () => void;
}) {
  const cadastrar = useCreateCredential();
  const { register, handleSubmit, formState } = useForm<
    CredentialFormValues,
    unknown,
    CreateCredentialRequest
  >({
    resolver: zodResolver(createCredentialFormSchema),
    defaultValues: { membershipId: '', council: 'CRMV', uf: '', number: '', title: '' },
  });

  const enviar = async (body: CreateCredentialRequest) => {
    await cadastrar.mutateAsync(body);
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-credencial"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-credencial" className="text-lg font-medium">
        {m.formCreate}
      </h2>
      <FormError message={cadastrar.error?.message ?? null} />
      <SelectField
        label={m.professional}
        placeholder={m.selecione}
        options={profissionais.map((p) => ({
          value: p.membershipId,
          label: p.status === 'ATIVO' ? p.name : `${p.name} (${m.inactive})`,
        }))}
        error={formState.errors.membershipId?.message}
        {...register('membershipId')}
      />
      <Field label={m.council} error={formState.errors.council?.message} {...register('council')} />
      <SelectField
        label={m.uf}
        placeholder={m.selecione}
        options={BRAZILIAN_STATES.map((uf) => ({ value: uf, label: uf }))}
        error={formState.errors.uf?.message}
        {...register('uf')}
      />
      <Field label={m.number} error={formState.errors.number?.message} {...register('number')} />
      <Field label={m.titleField} error={formState.errors.title?.message} {...register('title')} />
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

function VerifyForm({
  credencial,
  nome,
  onDone,
}: {
  readonly credencial: CredentialView;
  readonly nome: string;
  readonly onDone: () => void;
}) {
  const verificar = useVerifyCredential();
  const { register, handleSubmit, formState } = useForm<
    VerifyFormValues,
    unknown,
    VerifyCredentialRequest
  >({
    resolver: zodResolver(verifyCredentialFormSchema),
    defaultValues: { validUntil: '' },
  });

  const enviar = async (body: VerifyCredentialRequest) => {
    await verificar.mutateAsync({ id: credencial.id, body });
    onDone();
  };

  return (
    <form
      noValidate
      aria-label={m.verifyLabel(nome)}
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 className="text-lg font-medium">{m.formVerify}</h2>
      <FormError message={verificar.error?.message ?? null} />
      <Field
        type="date"
        label={m.validUntilField}
        error={formState.errors.validUntil?.message}
        {...register('validUntil')}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={formState.isSubmitting}>
          {m.confirmVerify}
        </Button>
        <Button variant="outline" onClick={onDone}>
          {m.cancel}
        </Button>
      </div>
    </form>
  );
}

function SuspendForm({
  credencial,
  nome,
  onDone,
}: {
  readonly credencial: CredentialView;
  readonly nome: string;
  readonly onDone: () => void;
}) {
  const suspender = useSuspendCredential();
  const { register, handleSubmit, formState } = useForm<SuspendCredentialRequest>({
    resolver: zodResolver(suspendCredentialRequestSchema),
    defaultValues: { reason: '' },
  });

  const enviar = async (body: SuspendCredentialRequest) => {
    await suspender.mutateAsync({ id: credencial.id, body });
    onDone();
  };

  return (
    <form
      noValidate
      aria-label={m.suspendLabel(nome)}
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 className="text-lg font-medium">{m.formSuspend}</h2>
      <FormError message={suspender.error?.message ?? null} />
      <AreaField
        label={m.reason}
        error={formState.errors.reason?.message}
        {...register('reason')}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={formState.isSubmitting}>
          {m.confirmSuspend}
        </Button>
        <Button variant="outline" onClick={onDone}>
          {m.back}
        </Button>
      </div>
    </form>
  );
}

/** Texto longo com label e erro ligados, como o `Field` (que é só de uma linha). */
function AreaField({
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
