import { can, type RecordStatus } from '@taxon/shared';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/field';
import { useMe } from '@/features/auth/session';
import { useState } from 'react';
import { useSetUserStatus, useUsersList } from './api';
import { ProfileAssignments } from './profile-assignments';
import { usersMessages as m } from './messages';

/**
 * Usuários do laboratório (PLANEJAMENTO §15): lista paginada por cursor. A edição permitida
 * pela API é a situação do vínculo; os perfis do vínculo abrem numa seção abaixo da lista.
 */
export function UsersPage() {
  const { grants } = useMe();
  const podeGerenciar = can(grants, 'user.manage', {});
  const lista = useUsersList();
  const mudarStatus = useSetUserStatus();
  const usuarios = lista.items;
  const [perfisDe, setPerfisDe] = useState<string | null>(null);
  const membroAberto = usuarios.find((u) => u.membershipId === perfisDe);

  return (
    <section aria-labelledby="titulo-usuarios" className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 id="titulo-usuarios" className="text-2xl font-semibold tracking-tight">
          {m.title}
        </h1>
      </header>

      <FormError message={lista.error?.message ?? mudarStatus.error?.message ?? null} />

      <table aria-labelledby="titulo-usuarios" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 font-medium">
              {m.name}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.email}
            </th>
            <th scope="col" className="py-2 font-medium">
              {m.memberType}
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
          {usuarios.map((u) => {
            const proximo: RecordStatus = u.status === 'ATIVO' ? 'INATIVO' : 'ATIVO';
            return (
              <tr key={u.membershipId} className="border-b">
                <td className="py-2">{u.name}</td>
                <td className="py-2">{u.email}</td>
                <td className="py-2">{m.memberTypes[u.memberType]}</td>
                <td className="py-2">
                  <span className="rounded-md border px-2 py-0.5 text-xs">
                    {m.statuses[u.status]}
                  </span>
                </td>
                {podeGerenciar && (
                  <td className="py-2 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={perfisDe === u.membershipId}
                      onClick={() => {
                        setPerfisDe(perfisDe === u.membershipId ? null : u.membershipId);
                      }}
                    >
                      {m.profilesOf(u.name)}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={mudarStatus.isPending}
                      aria-label={
                        u.status === 'ATIVO' ? m.deactivate(u.name) : m.reactivate(u.name)
                      }
                      onClick={() => {
                        mudarStatus.mutate({ membershipId: u.membershipId, status: proximo });
                      }}
                    >
                      {u.status === 'ATIVO' ? m.deactivateLabel : m.reactivateLabel}
                    </Button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {membroAberto !== undefined && (
        <ProfileAssignments key={membroAberto.membershipId} member={membroAberto} />
      )}

      {lista.isSuccess && usuarios.length === 0 && (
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
