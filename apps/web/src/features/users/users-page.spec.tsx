import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const BIA = {
  membershipId: '0193b6a0-0000-7000-8000-0000000000b1',
  userId: '0193b6a0-0000-7000-8000-0000000000c1',
  name: 'Bia Lima',
  email: 'bia@lab.com',
  memberType: 'LAB',
  status: 'ATIVO',
};
const CARLOS = {
  membershipId: '0193b6a0-0000-7000-8000-0000000000b2',
  userId: '0193b6a0-0000-7000-8000-0000000000c2',
  name: 'Carlos Souza',
  email: 'carlos@clinica.com',
  memberType: 'CLINIC',
  status: 'INATIVO',
};
const DANI = {
  membershipId: '0193b6a0-0000-7000-8000-0000000000b3',
  userId: '0193b6a0-0000-7000-8000-0000000000c3',
  name: 'Dani Reis',
  email: 'dani@lab.com',
  memberType: 'LAB',
  status: 'ATIVO',
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const gerente = () => sessaoAberta(aMe(['user.manage']));

describe('tela de usuários', () => {
  it('lista os usuários com tipo e situação em texto e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(),
        'GET /users?limit=50': () => pagina([BIA, CARLOS], CARLOS.membershipId),
        [`GET /users?limit=50&cursor=${CARLOS.membershipId}`]: () => pagina([DANI]),
      },
      '/users',
    );

    const tabela = await screen.findByRole('table', { name: 'Usuários' });
    expect(
      await within(tabela).findByRole('row', { name: /Bia Lima bia@lab.com Laboratório Ativo/ }),
    ).toBeVisible();
    expect(
      within(tabela).getByRole('row', { name: /Carlos Souza carlos@clinica.com Clínica Inativo/ }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(await within(tabela).findByText('Dani Reis')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('sem user.manage, só consulta', async () => {
    renderApp({ ...sessaoAberta(), 'GET /users?limit=50': () => pagina([BIA]) }, '/users');

    await screen.findByText('Bia Lima');

    expect(screen.queryByRole('button', { name: 'Desativar Bia Lima' })).not.toBeInTheDocument();
  });

  it('desativa um usuário e atualiza a lista', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /users?limit=50': sequence(pagina([BIA]), pagina([{ ...BIA, status: 'INATIVO' }])),
        [`PATCH /users/${BIA.membershipId}`]: () => ({
          status: 200,
          body: { ...BIA, status: 'INATIVO' },
        }),
      },
      '/users',
    );

    await user.click(await screen.findByRole('button', { name: 'Desativar Bia Lima' }));

    expect(
      await screen.findByRole('row', { name: /Bia Lima bia@lab.com Laboratório Inativo/ }),
    ).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')).toMatchObject({
      path: `/users/${BIA.membershipId}`,
      body: { status: 'INATIVO' },
    });
  });

  it('reativa um usuário inativo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /users?limit=50': sequence(pagina([CARLOS]), pagina([{ ...CARLOS, status: 'ATIVO' }])),
        [`PATCH /users/${CARLOS.membershipId}`]: () => ({
          status: 200,
          body: { ...CARLOS, status: 'ATIVO' },
        }),
      },
      '/users',
    );

    await user.click(await screen.findByRole('button', { name: 'Reativar Carlos Souza' }));

    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'ATIVO' });
    expect(
      await screen.findByRole('row', { name: /Carlos Souza carlos@clinica.com Clínica Ativo/ }),
    ).toBeVisible();
  });

  it('erro da API ao alterar o status aparece como alerta', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        'GET /users?limit=50': () => pagina([BIA]),
        [`PATCH /users/${BIA.membershipId}`]: () =>
          problem(404, 'MEMBERSHIP_NOT_FOUND', 'Usuário não encontrado neste laboratório.'),
      },
      '/users',
    );

    await user.click(await screen.findByRole('button', { name: 'Desativar Bia Lima' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Usuário não encontrado neste laboratório.',
    );
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp({ ...sessaoAberta(), 'GET /users?limit=50': () => ({ status: 500 }) }, '/users');

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a lista com ações é acessível', async () => {
    const { container } = renderApp(
      { ...gerente(), 'GET /users?limit=50': () => pagina([BIA, CARLOS]) },
      '/users',
    );

    await screen.findByText('Bia Lima');

    await expectAccessible(container);
  });
});
