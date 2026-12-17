import { useAllProfiles } from '@/lib/api/lookups';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  MEMBER_TYPES,
  type CreatedInvitationView,
  type CreateInvitationRequest,
} from '@taxon/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useCreateInvitation, useInvitationsList, useRevokeInvitation } from './api';
import { invitationsMessages as m } from './messages';
import { createInvitationFormSchema, type InvitationFormValues } from './schemas';

/**
 * Convites de acesso ao laboratório (PLANEJAMENTO §15): lista paginada por cursor, criação
 * com perfil e revogação em duas etapas. A segurança é do backend (`user.manage`).
 */
export function InvitationsPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'user.manage', {});
  const lista = useInvitationsList();
  const revogar = useRevokeInvitation();
  const [criando, setCriando] = useState(false);
  const [criado, setCriado] = useState<CreatedInvitationView | null>(null);
  const [revogandoId, setRevogandoId] = useState<string | null>(null);
  const convites = lista.items;

  return (
    <section aria-labelledby="titulo-convites" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-convites" className="text-2xl font-semibold tracking-tight">
          {m.title}
        </h1>
        {podeGerenciar && !criando && (
          <Button
            onClick={() => {
              setCriado(null);
              setCriando(true);
            }}
          >
            <Plus aria-hidden className="size-4" />
            {m.create}
          </Button>
        )}
      </header>

      {criando && (
        <InvitationForm
          onCriado={(novo) => {
            setCriando(false);
            setCriado(novo);
          }}
          onCancel={() => {
            setCriando(false);
          }}
        />
      )}

      {criado !== null && (
        <section
          aria-labelledby="titulo-token"
          className="flex flex-col gap-2 rounded-md border p-4"
        >
          <h2 id="titulo-token" className="text-lg font-medium">
            {m.tokenTitle(criado.email)}
          </h2>
          <p className="text-sm">{m.tokenHint}</p>
          <code className="break-all rounded-md border px-3 py-2 text-sm">{criado.token}</code>
          <Button
            variant="outline"
            className="self-start"
            onClick={() => {
              setCriado(null);
            }}
          >
            {m.close}
          </Button>
        </section>
      )}

      <FormError message={lista.error?.message ?? revogar.error?.message ?? null} />

      <table aria-labelledby="titulo-convites" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.email}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.type}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.profiles}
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
          {convites.map((c) => (
            <tr key={c.id} className="border-b">
              <td className="py-2">{c.email}</td>
              <td className="py-2">{m.memberTypes[c.memberType]}</td>
              <td className="num py-2">{m.profilesCount(c.profiles.length)}</td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {m.statuses[c.status]}
                </span>
              </td>
              {podeGerenciar && (
                <td className="py-2 text-right">
                  {c.status === 'PENDENTE' &&
                    (revogandoId === c.id ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setRevogandoId(null);
                          }}
                        >
                          {m.back}
                        </Button>
                        <Button
                          size="sm"
                          disabled={revogar.isPending}
                          onClick={() => {
                            revogar.mutate(c.id, {
                              onSuccess: () => {
                                setRevogandoId(null);
                              },
                            });
                          }}
                        >
                          {m.confirmRevoke}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={m.revoke(c.email)}
                        onClick={() => {
                          setRevogandoId(c.id);
                        }}
                      >
                        {m.revokeAction}
                      </Button>
                    ))}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {lista.isSuccess && convites.length === 0 && (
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

function InvitationForm({
  onCriado,
  onCancel,
}: {
  readonly onCriado: (criado: CreatedInvitationView) => void;
  readonly onCancel: () => void;
}) {
  const criar = useCreateInvitation();
  const vePerfis = can(useMe().grants, 'profile.manage', {});
  const perfis = useAllProfiles(vePerfis);
  const { register, handleSubmit, formState } = useForm<
    InvitationFormValues,
    unknown,
    CreateInvitationRequest
  >({
    resolver: zodResolver(createInvitationFormSchema),
    defaultValues: { email: '', memberType: 'LAB', profileId: '' },
  });

  const enviar = async (body: CreateInvitationRequest) => {
    onCriado(await criar.mutateAsync(body));
  };

  const opcoesPerfil = perfis.items
    .filter((p) => p.isActive)
    .map((p) => ({ value: p.id, label: p.name }));

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-convite"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-convite" className="text-lg font-medium">
        {m.formTitle}
      </h2>
      <FormError message={criar.error?.message ?? perfis.error?.message ?? null} />
      <Field
        label={m.email}
        type="email"
        autoComplete="off"
        error={formState.errors.email?.message}
        {...register('email')}
      />
      <SelectField
        label={m.memberType}
        options={MEMBER_TYPES.map((t) => ({ value: t, label: m.memberTypes[t] }))}
        error={formState.errors.memberType?.message}
        {...register('memberType')}
      />
      {vePerfis ? (
        <SelectField
          label={m.profile}
          placeholder={m.chooseProfile}
          options={opcoesPerfil}
          error={formState.errors.profileId?.message}
          {...register('profileId')}
        />
      ) : (
        <p className="text-sm text-destructive">{m.profilesForbidden}</p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={formState.isSubmitting || !vePerfis}>
          {m.submit}
        </Button>
        <Button variant="outline" onClick={onCancel}>
          {m.cancel}
        </Button>
      </div>
    </form>
  );
}
