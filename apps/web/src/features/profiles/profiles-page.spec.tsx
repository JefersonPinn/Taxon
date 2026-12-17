import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const GERENTE = {
  id: 'p1',
  name: 'Gerente',
  audience: 'LAB',
  templateKey: 'GERENTE',
  isActive: true,
  permissions: ['lab_unit.manage', 'profile.manage'],
};
const RECEPCAO = {
  id: 'p2',
  name: 'Recepção',
  audience: 'LAB',
  templateKey: null,
  isActive: false,
  permissions: ['lab_unit.manage'],
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

/** Pode conceder o que tem com escopo TENANT; permissões de clínica exigem `clinic.manage`. */
const admin = () => sessaoAberta(aMe(['profile.manage', 'lab_unit.manage', 'clinic.manage']));

const permissao = (form: HTMLElement, descricao: string) =>
  within(form).getByRole('checkbox', { name: new RegExp(descricao) });

describe('tela de perfis', () => {
  it('lista nome, público, origem, quantidade de permissões e situação', async () => {
    const { user } = renderApp(
      {
        ...admin(),
        'GET /profiles?limit=50': () => pagina([GERENTE], 'p1'),
        'GET /profiles?limit=50&cursor=p1': () => pagina([RECEPCAO]),
      },
      '/profiles',
    );

    const tabela = await screen.findByRole('table', { name: 'Perfis' });
    const linha = await within(tabela).findByRole('row', {
      name: /Gerente Laboratório Modelo 2 permissões Ativo/,
    });
    expect(within(linha).getByText('2 permissões')).toHaveClass('num');

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(
      await within(tabela).findByRole('row', {
        name: /Recepção Laboratório Personalizado 1 permissão Inativo/,
      }),
    ).toBeVisible();
  });

  it('cadastra perfil com as permissões do público escolhido', async () => {
    const { user, api } = renderApp(
      {
        ...admin(),
        'GET /profiles?limit=50': sequence(pagina([]), pagina([RECEPCAO])),
        'POST /profiles': () => ({ status: 201, body: RECEPCAO }),
      },
      '/profiles',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo perfil' }));
    const form = screen.getByRole('form', { name: 'Novo perfil' });
    await user.type(within(form).getByLabelText('Nome'), 'Recepção');
    expect(
      within(form).queryByRole('checkbox', { name: /Consultar pacientes da própria clínica/ }),
    ).not.toBeInTheDocument();
    await user.click(permissao(form, 'Gerenciar unidades do laboratório'));
    await user.click(within(form).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /Recepção/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/profiles')?.body).toEqual({
      name: 'Recepção',
      audience: 'LAB',
      permissions: ['lab_unit.manage'],
    });
  });

  it('ao trocar para clínica, mostra só permissões de clínica e descarta as de laboratório', async () => {
    const { user, api } = renderApp(
      {
        ...admin(),
        'GET /profiles?limit=50': () => pagina([]),
        'POST /profiles': () => ({ status: 201, body: RECEPCAO }),
      },
      '/profiles',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo perfil' }));
    const form = screen.getByRole('form', { name: 'Novo perfil' });
    await user.type(within(form).getByLabelText('Nome'), 'Veterinário parceiro');
    await user.click(permissao(form, 'Gerenciar unidades do laboratório'));
    await user.selectOptions(within(form).getByLabelText('Público'), 'Clínica');
    await user.click(permissao(form, 'Ver e baixar laudos'));
    await user.click(within(form).getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Novo perfil' });
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/profiles')?.body).toEqual({
      name: 'Veterinário parceiro',
      audience: 'CLINIC',
      permissions: ['clinic.report.read'],
    });
  });

  it('não deixa conceder permissão que a pessoa não tem (RN-PRM-11) e exige ao menos uma', async () => {
    const { user, api } = renderApp(
      { ...admin(), 'GET /profiles?limit=50': () => pagina([]) },
      '/profiles',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo perfil' }));
    const form = screen.getByRole('form', { name: 'Novo perfil' });
    await user.type(within(form).getByLabelText('Nome'), 'Catálogo');
    await user.click(within(form).getByRole('button', { name: 'Salvar' }));
    expect(await within(form).findByText('Escolha ao menos uma permissão.')).toBeVisible();

    const catalogo = permissao(form, 'Gerenciar espécies, tipos de amostra, analitos e exames');
    expect(catalogo).toHaveAccessibleDescription('Você não tem esta permissão para conceder.');
    await user.click(catalogo);
    await user.click(within(form).getByRole('button', { name: 'Salvar' }));

    expect(
      await within(form).findByText(
        'Você não pode conceder: Gerenciar espécies, tipos de amostra, analitos e exames.',
      ),
    ).toBeVisible();
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/profiles')).toBe(false);
  });

  it('na edição, só as permissões mudaram: substitui a lista e não mexe no nome', async () => {
    const { user, api } = renderApp(
      {
        ...admin(),
        'GET /profiles?limit=50': () => pagina([RECEPCAO]),
        'PUT /profiles/p2/permissions': () => ({
          status: 200,
          body: { ...RECEPCAO, permissions: ['lab_unit.manage', 'profile.manage'] },
        }),
      },
      '/profiles',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Recepção' }));
    const form = screen.getByRole('form', { name: 'Editar perfil' });
    expect(within(form).queryByLabelText('Público')).not.toBeInTheDocument();
    expect(permissao(form, 'Gerenciar unidades do laboratório')).toBeChecked();
    await user.click(permissao(form, 'Criar e editar perfis de acesso'));
    await user.click(within(form).getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Novo perfil' });
    expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
      permissions: ['lab_unit.manage', 'profile.manage'],
    });
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('na edição, reativar e renomear vai pelo PATCH, sem substituir permissões', async () => {
    const { user, api } = renderApp(
      {
        ...admin(),
        'GET /profiles?limit=50': () => pagina([RECEPCAO]),
        'PATCH /profiles/p2': () => ({ status: 200, body: { ...RECEPCAO, isActive: true } }),
      },
      '/profiles',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Recepção' }));
    await user.clear(screen.getByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), 'Recepção central');
    await user.click(screen.getByLabelText('Ativo'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Novo perfil' });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'Recepção central',
      isActive: true,
    });
    expect(api.calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('mostra o erro da API no formulário', async () => {
    const { user } = renderApp(
      {
        ...admin(),
        'GET /profiles?limit=50': () => pagina([]),
        'POST /profiles': () =>
          problem(409, 'PROFILE_NAME_TAKEN', 'Já existe um perfil com esse nome.'),
      },
      '/profiles',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo perfil' }));
    const form = screen.getByRole('form', { name: 'Novo perfil' });
    await user.type(within(form).getByLabelText('Nome'), 'Gerente');
    await user.click(permissao(form, 'Gerenciar unidades do laboratório'));
    await user.click(within(form).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe um perfil com esse nome.',
    );
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...admin(), 'GET /profiles?limit=50': () => pagina([GERENTE]) },
      '/profiles',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Gerente' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH' || c.method === 'PUT')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp({ ...admin(), 'GET /profiles?limit=50': () => ({ status: 500 }) }, '/profiles');

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...admin(), 'GET /profiles?limit=50': () => pagina([GERENTE, RECEPCAO]) },
      '/profiles',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo perfil' }));

    await expectAccessible(container);
  });
});
