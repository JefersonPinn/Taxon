import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const SANGUE = {
  id: 't1',
  name: 'Sangue total',
  container: 'Tubo EDTA',
  instructions: null,
  isActive: true,
};
const URINA = {
  id: 't2',
  name: 'Urina',
  container: null,
  instructions: 'Coletar jato médio.',
  isActive: false,
};
const FEZES = {
  id: 't3',
  name: 'Fezes',
  container: 'Pote coletor',
  instructions: null,
  isActive: true,
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const gerente = () => sessaoAberta(aMe(['catalog.manage']));

describe('tela de tipos de amostra', () => {
  it('lista os tipos com status em texto e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(),
        'GET /sample-types?limit=50': () => pagina([SANGUE, URINA], 't2'),
        'GET /sample-types?limit=50&cursor=t2': () => pagina([FEZES]),
      },
      '/sample-types',
    );

    const tabela = await screen.findByRole('table', { name: 'Tipos de amostra' });
    expect(
      await within(tabela).findByRole('row', { name: /Sangue total Tubo EDTA Ativo/ }),
    ).toBeVisible();
    expect(within(tabela).getByRole('row', { name: /Urina — Inativo/ })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(await within(tabela).findByText('Fezes')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('sem catalog.manage, só consulta', async () => {
    renderApp(
      { ...sessaoAberta(), 'GET /sample-types?limit=50': () => pagina([SANGUE]) },
      '/sample-types',
    );

    await screen.findByText('Sangue total');

    expect(screen.queryByRole('button', { name: 'Novo tipo de amostra' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Sangue total' })).not.toBeInTheDocument();
  });

  it('cadastra tipo e atualiza a lista; tubo e instruções vão como informados', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /sample-types?limit=50': sequence(pagina([SANGUE]), pagina([SANGUE, URINA])),
        'POST /sample-types': () => ({ status: 201, body: URINA }),
      },
      '/sample-types',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo tipo de amostra' }));
    await user.type(screen.getByLabelText('Nome'), ' Urina ');
    await user.type(screen.getByLabelText('Tubo'), 'Pote coletor');
    await user.type(screen.getByLabelText('Instruções'), 'Coletar jato médio.');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Urina')).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/sample-types')?.body).toEqual({
      name: 'Urina',
      container: 'Pote coletor',
      instructions: 'Coletar jato médio.',
    });
    expect(screen.queryByLabelText('Instruções')).not.toBeInTheDocument();
  });

  it('valida no formulário antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /sample-types?limit=50': () => pagina([]) },
      '/sample-types',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo tipo de amostra' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Campo obrigatório.')).toBeVisible();
    expect(screen.getByLabelText('Nome')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/sample-types')).toBe(false);
  });

  it('mostra o erro da API no formulário (nome repetido)', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        'GET /sample-types?limit=50': () => pagina([SANGUE]),
        'POST /sample-types': () =>
          problem(409, 'SAMPLE_TYPE_NAME_TAKEN', 'Já existe um tipo de amostra com esse nome.'),
      },
      '/sample-types',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo tipo de amostra' }));
    await user.type(screen.getByLabelText('Nome'), 'sangue total');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe um tipo de amostra com esse nome.',
    );
  });

  it('edita e desativa um tipo de amostra', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /sample-types?limit=50': sequence(
          pagina([SANGUE]),
          pagina([{ ...SANGUE, isActive: false }]),
        ),
        'PATCH /sample-types/t1': () => ({ status: 200, body: { ...SANGUE, isActive: false } }),
      },
      '/sample-types',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Sangue total' }));
    expect(screen.getByLabelText('Tubo')).toHaveValue('Tubo EDTA');
    await user.click(screen.getByLabelText('Ativo'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(
      await screen.findByRole('row', { name: /Sangue total Tubo EDTA Inativo/ }),
    ).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'Sangue total',
      container: 'Tubo EDTA',
      instructions: null,
      isActive: false,
    });
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /sample-types?limit=50': () => pagina([SANGUE]) },
      '/sample-types',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Sangue total' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      { ...sessaoAberta(), 'GET /sample-types?limit=50': () => ({ status: 500 }) },
      '/sample-types',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), 'GET /sample-types?limit=50': () => pagina([SANGUE, FEZES]) },
      '/sample-types',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo tipo de amostra' }));

    await expectAccessible(container);
  });
});
