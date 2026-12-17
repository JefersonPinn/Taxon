import { Link, Outlet } from '@tanstack/react-router';
import { LogOut } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { useMe, useSession } from '@/features/auth/session';
import { appMessages as m } from './messages';
import { visibleNav } from './nav';

const LINK =
  'block rounded-md px-2 py-1 text-sm hover:bg-accent data-[status=active]:bg-accent data-[status=active]:font-medium';

/** Estrutura das telas autenticadas: laboratório atual, troca de laboratório, menu e saída. */
export function AppShell() {
  const me = useMe();
  const { switchTenant, logout } = useSession();
  const labId = useId();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center gap-4 border-b px-6 py-3">
        <span className="text-lg font-semibold tracking-tight">{m.brand}</span>
        <div className="flex items-center gap-2">
          <label htmlFor={labId} className="text-sm text-muted-foreground">
            {m.lab}
          </label>
          <select
            id={labId}
            value={me.tenantId}
            onChange={(e) => void switchTenant(e.target.value)}
            className="h-8 rounded-md border bg-background px-2 text-sm"
          >
            {me.memberships.map((v) => (
              <option key={v.tenantId} value={v.tenantId}>
                {v.tenantName}
              </option>
            ))}
          </select>
        </div>
        <span className="ml-auto text-sm">{me.user.name}</span>
        <Button variant="outline" size="sm" onClick={() => void logout()}>
          <LogOut aria-hidden className="size-4" />
          {m.logout}
        </Button>
      </header>
      <div className="flex flex-1">
        <nav aria-label={m.nav} className="flex w-56 flex-col gap-4 border-r p-4">
          <Link to="/" activeOptions={{ exact: true }} className={LINK}>
            {m.home}
          </Link>
          {visibleNav(me.grants).map((grupo) => (
            <div key={grupo.label} className="flex flex-col gap-1">
              <h2 className="px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {grupo.label}
              </h2>
              <ul className="flex flex-col gap-1">
                {grupo.items.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to} className={LINK}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function HomePage() {
  const me = useMe();
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">{m.welcome(me.user.name)}</h1>
      <p className="text-muted-foreground">{m.welcomeHint}</p>
    </section>
  );
}
