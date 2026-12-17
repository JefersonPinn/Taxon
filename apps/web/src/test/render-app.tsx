import type { MeView, PermissionCode } from '@taxon/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/app';
import { fakeApi, type Handler } from './fake-api';

export const LAB_1 = '0193b6a0-0000-7000-8000-0000000000a1';
export const LAB_2 = '0193b6a0-0000-7000-8000-0000000000a2';

/** Sessão de teste: vínculo nos dois laboratórios, permissões no laboratório atual. */
export function aMe(permissions: readonly PermissionCode[] = [], tenantId: string = LAB_1): MeView {
  return {
    user: { id: 'u1', name: 'Bia Lima', email: 'bia@lab.com', mfaEnabled: true },
    tenantId,
    membershipId: 'm1',
    memberships: [
      { tenantId: LAB_1, membershipId: 'm1', tenantName: 'Lab Norte' },
      { tenantId: LAB_2, membershipId: 'm2', tenantName: 'Lab Sul' },
    ],
    grants: [
      {
        profileId: 'p1' as MeView['grants'][number]['profileId'],
        profileName: 'Perfil',
        permissions,
        scope: { type: 'TENANT' },
      },
    ],
  };
}

/** Rotas de uma sessão já aberta: o refresh em cookie devolve token e o /me. */
export const sessaoAberta = (me: MeView = aMe()): Record<string, Handler> => ({
  'POST /auth/refresh': () => ({
    status: 200,
    body: { step: 'DONE', accessToken: 'tok-1', tenantId: me.tenantId },
  }),
  'GET /me': () => ({ status: 200, body: me }),
});

export function renderApp(routes: Record<string, Handler>, path = '/') {
  const api = fakeApi(routes);
  const history = createMemoryHistory({ initialEntries: [path] });
  const user = userEvent.setup();
  const utils = render(<App fetch={api.fetch} history={history} />);
  return { ...utils, api, user, history };
}
