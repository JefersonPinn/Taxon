import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  PERMISSION_AUDIENCES,
  ungrantable,
  type PermissionCode,
  type ProfileView,
} from '@taxon/shared';
import { Pencil, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { CheckboxField, Field, FormError, SelectField } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useProfileList, useSaveProfile } from './api';
import { profilesMessages as m } from './messages';
import {
  permissionsOf,
  profileFormSchema,
  type ProfileFormOutput,
  type ProfileFormValues,
} from './schemas';

type Edicao = { readonly id: null } | ProfileView;

/** Perfis de acesso (PLANEJAMENTO §6.2): permissões do catálogo do shared, por público. */
export function ProfilesPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'profile.manage', {});
  const lista = useProfileList();
  const [edicao, setEdicao] = useState<Edicao | null>(null);

  return (
    <section aria-labelledby="titulo-perfis" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-perfis" className="text-2xl font-semibold tracking-tight">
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
        <ProfileForm
          key={edicao.id ?? 'novo'}
          edicao={edicao}
          onDone={() => {
            setEdicao(null);
          }}
        />
      )}

      <FormError message={lista.error?.message ?? null} />

      <table aria-labelledby="titulo-perfis" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            {[m.name, m.audience, m.origin, m.permissions, m.status].map((t) => (
              <th key={t} scope="col" className="py-2 font-medium">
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
          {lista.items.map((p) => (
            <tr key={p.id} className="border-b">
              <td className="py-2">{p.name}</td>
              <td className="py-2">{m.audiences[p.audience]}</td>
              <td className="py-2">{p.templateKey === null ? m.custom : m.template}</td>
              <td className="py-2">
                <span className="num">{m.permissionsCount(p.permissions.length)}</span>
              </td>
              <td className="py-2">
                <span className="rounded-md border px-2 py-0.5 text-xs">
                  {p.isActive ? m.active : m.inactive}
                </span>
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

const mesmasPermissoes = (a: readonly PermissionCode[], b: readonly PermissionCode[]) =>
  a.length === b.length && a.every((c) => b.includes(c));

function ProfileForm({ edicao, onDone }: { readonly edicao: Edicao; readonly onDone: () => void }) {
  const { grants } = useMe();
  const salvar = useSaveProfile();
  const originais = edicao.id === null ? [] : edicao.permissions;
  const naoConcede = useId();
  const { register, handleSubmit, formState, control } = useForm<
    ProfileFormValues,
    unknown,
    ProfileFormOutput
  >({
    resolver: zodResolver(profileFormSchema(grants, originais)),
    defaultValues:
      edicao.id === null
        ? { name: '', audience: 'LAB', isActive: true, permissions: [] }
        : {
            name: edicao.name,
            audience: edicao.audience,
            isActive: edicao.isActive,
            permissions: [...edicao.permissions],
          },
  });
  const publico = useWatch({ control, name: 'audience' });
  const erros = formState.errors;

  const enviar = async (v: ProfileFormOutput) => {
    if (edicao.id === null) {
      await salvar.mutateAsync({
        id: null,
        body: { name: v.name, audience: v.audience, permissions: [...v.permissions] },
      });
    } else {
      const mudouCadastro = v.name !== edicao.name || v.isActive !== edicao.isActive;
      await salvar.mutateAsync({
        id: edicao.id,
        changes: mudouCadastro ? { name: v.name, isActive: v.isActive } : null,
        permissions: mesmasPermissoes(v.permissions, edicao.permissions)
          ? null
          : { permissions: [...v.permissions] },
      });
    }
    onDone();
  };

  return (
    <form
      noValidate
      aria-labelledby="titulo-form-perfil"
      className="flex flex-col gap-4 rounded-md border p-4"
      onSubmit={(e) => void handleSubmit(enviar)(e).catch(() => undefined)}
    >
      <h2 id="titulo-form-perfil" className="text-lg font-medium">
        {edicao.id === null ? m.formCreate : m.formEdit}
      </h2>
      <FormError message={salvar.error?.message ?? null} />
      <Field label={m.name} error={erros.name?.message} {...register('name')} />
      {edicao.id === null ? (
        <SelectField
          label={m.audience}
          options={PERMISSION_AUDIENCES.map((a) => ({ value: a, label: m.audiences[a] }))}
          {...register('audience')}
        />
      ) : (
        <p className="text-sm">
          {m.audience}: {m.audiences[edicao.audience]}
        </p>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{m.permissions}</legend>
        <p id={naoConcede} className="sr-only">
          {m.cannotGrant}
        </p>
        {permissionsOf(publico).map((p) => {
          const bloqueada = ungrantable(grants, [p.code]).length > 0;
          const exigencias = [
            p.requiresMfa ? m.requiresMfa : null,
            p.requiresCredential ? m.requiresCredential : null,
          ].filter((x) => x !== null);
          return (
            <label key={p.code} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                value={p.code}
                aria-describedby={bloqueada ? naoConcede : undefined}
                {...register('permissions')}
              />
              <span>
                {p.description}
                {exigencias.length > 0 && (
                  <span className="text-muted-foreground"> ({exigencias.join(', ')})</span>
                )}
              </span>
              {bloqueada && (
                <span aria-hidden className="text-xs text-muted-foreground">
                  {m.cannotGrant}
                </span>
              )}
            </label>
          );
        })}
        {erros.permissions?.message === undefined ? null : (
          <p className="text-sm text-destructive">{erros.permissions.message}</p>
        )}
      </fieldset>
      {edicao.id !== null && <CheckboxField label={m.active} {...register('isActive')} />}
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
