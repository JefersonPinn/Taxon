import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence, type FakeRequest } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const PERFIL = '0193b6a0-0000-7000-8000-0000000000d1';
const CONVITE_NOVO = '0193b6a0-0000-7000-8000-0000000000e1';
const CONVITE_ACEITO = '0193b6a0-0000-7000-8000-0000000000e2';

const PENDENTE = {
  id: CONVITE_NOVO,
  email: 'novo@lab.com',
  memberType: 'LAB',
  profiles: [{ profileId: PERFIL, scopeType: 'TENANT' }],
  status: 'PENDENTE',
  expiresAt: '2026-12-31T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
};
const ACEITO = {
  id: CONVITE_ACEITO,
  email: 'ana@clinica.com',
  memberType: 'CLINIC',
  profiles: [
    { profileId: PERFIL, scopeType: 'TENANT' },
    { profileId: PERFIL, scopeType: 'TENANT' },
  ],
  status: 'ACEITO',
  expiresAt: '2026-11-01T00:00:00.000Z',
  createdAt: '2026-10-01T00:00:00.000Z',
};
const GERENTE = {
  id: PERFIL,
  name: 'Gerente',
  audience: 'LAB',
  templateKey: null,
  isActive: true,
  permissions: ['user.manage'],
};

const chamadasDeConvite = (calls: readonly FakeRequest[], method: string) =>
  calls.filter((c) => c.method === method && c.path.startsWith('/invitations'));

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const gerente = () => sessaoAberta(aMe(['user.manage', 'profile.manage']));
const comPerfis = { 'GET /profiles?limit=50': () => pagina([GERENTE]) };

describe('tela de convites', () => {
  it('lista os convites com status em texto e revoga só os pendentes', async () => {
    renderApp(
      {
        ...gerente(),
        ...comPerfis,
        'GET /invitations?limit=50': () => pagina([PENDENTE, ACEITO]),
      },
      '/invitations',
    );

    const tabela = await screen.findByRole('table', { name: 'Convites' });
    expect(
      await within(tabela).findByRole('row', {
        name: /novo@lab.com Laboratório 1 perfil Pendente/,
      }),
    ).toBeVisible();
    expect(
      within(tabela).getByRole('row', { name: /ana@clinica.com Clínica 2 perfis Aceito/ }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Revogar convite de novo@lab.com' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Revogar convite de ana@clinica.com' }),
    ).not.toBeInTheDocument();
  });

  it('sem user.manage, só consulta', async () => {
    renderApp(
      { ...sessaoAberta(), 'GET /invitations?limit=50': () => pagina([PENDENTE]) },
      '/invitations',
    );

    await screen.findByText('novo@lab.com');

    expect(screen.queryByRole('button', { name: 'Novo convite' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Revogar convite de novo@lab.com' }),
    ).not.toBeInTheDocument();
  });

  it('cria convite com e-mail normalizado, mostra o token e atualiza a lista', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...comPerfis,
        'GET /invitations?limit=50': sequence(pagina([]), pagina([PENDENTE])),
        'POST /invitations': () => ({
          status: 201,
          body: { ...PENDENTE, token: 'tok-convite-123' },
        }),
      },
      '/invitations',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo convite' }));
    await user.type(screen.getByLabelText('E-mail'), ' Novo@Lab.com ');
    await user.selectOptions(await screen.findByLabelText('Perfil'), PERFIL);
    await user.click(screen.getByRole('button', { name: 'Enviar convite' }));

    expect(await screen.findByText('tok-convite-123')).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/invitations')?.body).toEqual({
      email: 'novo@lab.com',
      memberType: 'LAB',
      profiles: [{ profileId: PERFIL, scopeType: 'TENANT' }],
    });
    expect(
      await screen.findByRole('row', { name: /novo@lab.com Laboratório 1 perfil Pendente/ }),
    ).toBeVisible();
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument();
  });

  it('sem profile.manage, explica que não dá para escolher o perfil e não envia', async () => {
    const { user, api } = renderApp(
      {
        ...sessaoAberta(aMe(['user.manage'])),
        'GET /invitations?limit=50': () => pagina([]),
      },
      '/invitations',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo convite' }));

    expect(screen.getByText(/permissão de gerenciar perfis/)).toBeVisible();
    expect(screen.queryByLabelText('Perfil')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar convite' })).toBeDisabled();
    expect(api.calls.some((c) => c.path.startsWith('/profiles'))).toBe(false);
  });

  it('valida no formulário antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...comPerfis, 'GET /invitations?limit=50': () => pagina([]) },
      '/invitations',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo convite' }));
    await user.click(screen.getByRole('button', { name: 'Enviar convite' }));

    expect(await screen.findByText('Informe o e-mail.')).toBeVisible();
    expect(screen.getByText('Escolha um perfil.')).toBeVisible();
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
    expect(chamadasDeConvite(api.calls, 'POST')).toHaveLength(0);
  });

  it('mostra o erro da API no formulário', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        ...comPerfis,
        'GET /invitations?limit=50': () => pagina([]),
        'POST /invitations': () =>
          problem(
            409,
            'INVITATION_ALREADY_PENDING',
            'Já existe um convite pendente para este e-mail.',
          ),
      },
      '/invitations',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo convite' }));
    await user.type(screen.getByLabelText('E-mail'), 'novo@lab.com');
    await user.selectOptions(await screen.findByLabelText('Perfil'), PERFIL);
    await user.click(screen.getByRole('button', { name: 'Enviar convite' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe um convite pendente para este e-mail.',
    );
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...comPerfis, 'GET /invitations?limit=50': () => pagina([]) },
      '/invitations',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo convite' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument();
    expect(chamadasDeConvite(api.calls, 'POST')).toHaveLength(0);
  });

  it('revoga só depois de confirmar e atualiza a lista', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /invitations?limit=50': sequence(
          pagina([PENDENTE]),
          pagina([{ ...PENDENTE, status: 'REVOGADO' }]),
        ),
        [`POST /invitations/${CONVITE_NOVO}/revoke`]: () => ({
          status: 200,
          body: { ...PENDENTE, status: 'REVOGADO' },
        }),
      },
      '/invitations',
    );

    await user.click(
      await screen.findByRole('button', { name: 'Revogar convite de novo@lab.com' }),
    );
    expect(chamadasDeConvite(api.calls, 'POST')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Confirmar revogação' }));

    expect(
      await screen.findByRole('row', { name: /novo@lab.com Laboratório 1 perfil Revogado/ }),
    ).toBeVisible();
    expect(chamadasDeConvite(api.calls, 'POST').map((c) => c.path)).toEqual([
      `/invitations/${CONVITE_NOVO}/revoke`,
    ]);
  });

  it('Voltar na confirmação não chama a API', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /invitations?limit=50': () => pagina([PENDENTE]) },
      '/invitations',
    );

    await user.click(
      await screen.findByRole('button', { name: 'Revogar convite de novo@lab.com' }),
    );
    await user.click(screen.getByRole('button', { name: 'Voltar' }));

    expect(
      await screen.findByRole('button', { name: 'Revogar convite de novo@lab.com' }),
    ).toBeVisible();
    expect(chamadasDeConvite(api.calls, 'POST')).toHaveLength(0);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      { ...sessaoAberta(), 'GET /invitations?limit=50': () => ({ status: 500 }) },
      '/invitations',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      {
        ...gerente(),
        ...comPerfis,
        'GET /invitations?limit=50': () => pagina([PENDENTE, ACEITO]),
      },
      '/invitations',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo convite' }));

    await expectAccessible(container);
  });
});
