import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../test/fake-api';
import { aMe, LAB_1, LAB_2, renderApp, sessaoAberta } from '../test/render-app';

const semSessao = { 'POST /auth/refresh': () => problem(401, 'UNAUTHENTICATED', 'x') };

describe('login e sessão', () => {
  it('sem sessão, mostra o login acessível', async () => {
    const { container } = renderApp(semSessao);

    expect(await screen.findByRole('heading', { name: 'Entrar no Taxon' })).toBeInTheDocument();
    await expectAccessible(container);
  });

  it('valida o formulário antes de chamar a API', async () => {
    const { user, api } = renderApp(semSessao);

    await user.click(await screen.findByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('E-mail inválido.')).toBeInTheDocument();
    expect(api.calls.map((c) => c.path)).toEqual(['/auth/refresh']);
  });

  it('senha errada mostra a mensagem da API', async () => {
    const { user } = renderApp({
      ...semSessao,
      'POST /auth/login': () => problem(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.'),
    });

    await user.type(await screen.findByLabelText('E-mail'), 'bia@lab.com');
    await user.type(screen.getByLabelText('Senha'), 'errada');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
  });

  it('com MFA e vários laboratórios, pede o código e a escolha, e abre o laboratório escolhido', async () => {
    const { user, api } = renderApp({
      ...semSessao,
      'POST /auth/login': () => ({ status: 200, body: { step: 'MFA', token: 'etapa-1' } }),
      'POST /auth/mfa/verify': () => ({
        status: 200,
        body: {
          step: 'SELECT_TENANT',
          token: 'etapa-2',
          tenants: [
            { tenantId: LAB_1, name: 'Lab Norte', memberType: 'LAB' },
            { tenantId: LAB_2, name: 'Lab Sul', memberType: 'LAB' },
          ],
        },
      }),
      'POST /auth/switch-tenant': () => ({
        status: 200,
        body: { step: 'DONE', accessToken: 'tok-2', tenantId: LAB_2 },
      }),
      'GET /me': () => ({ status: 200, body: aMe([], LAB_2) }),
    });

    await user.type(await screen.findByLabelText('E-mail'), 'bia@lab.com');
    await user.type(screen.getByLabelText('Senha'), 'senha-correta');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await user.type(await screen.findByLabelText('Código do autenticador'), '123456');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await user.click(await screen.findByRole('button', { name: 'Lab Sul' }));

    expect(await screen.findByRole('combobox', { name: 'Laboratório' })).toHaveValue(LAB_2);
    expect(api.calls.find((c) => c.path === '/auth/mfa/verify')?.body).toEqual({
      token: 'etapa-1',
      code: '123456',
    });
    expect(api.calls.find((c) => c.path === '/auth/switch-tenant')?.body).toEqual({
      tenantId: LAB_2,
      selectionToken: 'etapa-2',
    });
    expect(api.calls.find((c) => c.path === '/me')?.authorization).toBe('Bearer tok-2');
  });

  it('ao recarregar, recupera a sessão pelo refresh sem pedir login', async () => {
    const { api } = renderApp(sessaoAberta());

    expect(await screen.findByText('Bia Lima')).toBeInTheDocument();
    expect(api.calls.filter((c) => c.path === '/auth/refresh')).toHaveLength(1);
  });

  it('trocar de laboratório pede novo token e recarrega a sessão', async () => {
    const { user, api } = renderApp({
      ...sessaoAberta(),
      'GET /me': sequence({ status: 200, body: aMe() }, { status: 200, body: aMe([], LAB_2) }),
      'POST /auth/switch-tenant': () => ({
        status: 200,
        body: { step: 'DONE', accessToken: 'tok-sul', tenantId: LAB_2 },
      }),
    });

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Laboratório' }), LAB_2);

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Laboratório' })).toHaveValue(LAB_2);
    });
    expect(api.calls.find((c) => c.path === '/auth/switch-tenant')?.body).toEqual({
      tenantId: LAB_2,
    });
    expect(api.calls.at(-1)).toMatchObject({ path: '/me', authorization: 'Bearer tok-sul' });
  });

  it('sair encerra a sessão e volta ao login', async () => {
    const { user, api } = renderApp({
      ...sessaoAberta(),
      'POST /auth/logout': () => ({ status: 204 }),
    });

    await user.click(await screen.findByRole('button', { name: 'Sair' }));

    expect(await screen.findByRole('heading', { name: 'Entrar no Taxon' })).toBeInTheDocument();
    expect(api.calls.some((c) => c.path === '/auth/logout')).toBe(true);
  });

  it('a estrutura da sessão aberta é acessível e navegável', async () => {
    const { container, user, history } = renderApp(sessaoAberta());

    await user.click(await screen.findByRole('link', { name: 'Espécies' }));

    await waitFor(() => {
      expect(history.location.pathname).toBe('/species');
    });
    await expectAccessible(container);
  });
});

describe('menu por permissão (só UX; a segurança é do backend)', () => {
  const linksDoMenu = async () => {
    const menu = await screen.findByRole('navigation', { name: 'Menu principal' });
    return within(menu)
      .getAllByRole('link')
      .map((l) => l.textContent);
  };

  it('sem permissões, mostra só o que qualquer sessão consulta (catálogo técnico)', async () => {
    renderApp(sessaoAberta());

    expect(await linksDoMenu()).toEqual([
      'Início',
      'Espécies',
      'Tipos de amostra',
      'Analitos',
      'Exames',
      'Faixas de referência',
    ]);
    expect(screen.queryByRole('heading', { name: 'Organização' })).not.toBeInTheDocument();
  });

  it('cada cadastro aparece com a permissão que a API exige para listá-lo', async () => {
    renderApp(
      sessaoAberta(
        aMe([
          'lab_unit.manage',
          'clinic.manage',
          'user.manage',
          'profile.manage',
          'credential.verify',
          'price_table.manage',
          'patient.read',
        ]),
      ),
    );

    expect(await linksDoMenu()).toEqual([
      'Início',
      'Unidades',
      'Clínicas',
      'Usuários',
      'Convites',
      'Perfis',
      'Credenciais',
      'Espécies',
      'Tipos de amostra',
      'Analitos',
      'Exames',
      'Faixas de referência',
      'Tabelas de preço',
      'Tutores',
      'Pacientes',
    ]);
    expect(screen.getByRole('heading', { name: 'Organização' })).toBeVisible();
  });

  it('o link leva à rota do cadastro', async () => {
    const { user, history } = renderApp(sessaoAberta(aMe(['patient.read'])));

    await user.click(await screen.findByRole('link', { name: 'Pacientes' }));

    await waitFor(() => {
      expect(history.location.pathname).toBe('/patients');
    });
  });
});
