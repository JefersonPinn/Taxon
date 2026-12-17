import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const CAO = { id: 's1', commonName: 'Cão', scientificName: 'Canis familiaris', isActive: true };
const GATO = { id: 's2', commonName: 'Gato', scientificName: null, isActive: false };
const AVE = { id: 's3', commonName: 'Calopsita', scientificName: null, isActive: true };

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const gerente = () => sessaoAberta(aMe(['catalog.manage']));

describe('tela de espécies', () => {
  it('lista as espécies com status em texto e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(),
        'GET /species?limit=50': () => pagina([CAO, GATO], 's2'),
        'GET /species?limit=50&cursor=s2': () => pagina([AVE]),
      },
      '/species',
    );

    const tabela = await screen.findByRole('table', { name: 'Espécies' });
    expect(
      await within(tabela).findByRole('row', { name: /Cão Canis familiaris Ativa/ }),
    ).toBeVisible();
    expect(within(tabela).getByRole('row', { name: /Gato — Inativa/ })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(await within(tabela).findByText('Calopsita')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('sem catalog.manage, só consulta', async () => {
    renderApp({ ...sessaoAberta(), 'GET /species?limit=50': () => pagina([CAO]) }, '/species');

    await screen.findByText('Cão');

    expect(screen.queryByRole('button', { name: 'Nova espécie' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Cão' })).not.toBeInTheDocument();
  });

  it('cadastra espécie e atualiza a lista; nome científico vazio vai como nulo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /species?limit=50': sequence(pagina([CAO]), pagina([CAO, AVE])),
        'POST /species': () => ({ status: 201, body: AVE }),
      },
      '/species',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova espécie' }));
    await user.type(screen.getByLabelText('Nome comum'), ' Calopsita ');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Calopsita')).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/species')?.body).toEqual({
      commonName: 'Calopsita',
      scientificName: null,
    });
    expect(screen.queryByLabelText('Nome comum')).not.toBeInTheDocument();
  });

  it('valida no formulário antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /species?limit=50': () => pagina([]) },
      '/species',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova espécie' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Campo obrigatório.')).toBeVisible();
    expect(screen.getByLabelText('Nome comum')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/species')).toBe(false);
  });

  it('mostra o erro da API no formulário (nome repetido)', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        'GET /species?limit=50': () => pagina([CAO]),
        'POST /species': () =>
          problem(409, 'SPECIES_NAME_TAKEN', 'Já existe uma espécie com esse nome.'),
      },
      '/species',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova espécie' }));
    await user.type(screen.getByLabelText('Nome comum'), 'cão');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe uma espécie com esse nome.',
    );
  });

  it('edita e desativa uma espécie', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /species?limit=50': sequence(pagina([CAO]), pagina([{ ...CAO, isActive: false }])),
        'PATCH /species/s1': () => ({ status: 200, body: { ...CAO, isActive: false } }),
      },
      '/species',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Cão' }));
    expect(screen.getByLabelText('Nome científico')).toHaveValue('Canis familiaris');
    await user.click(screen.getByLabelText('Ativa'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /Cão Canis familiaris Inativa/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      commonName: 'Cão',
      scientificName: 'Canis familiaris',
      isActive: false,
    });
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /species?limit=50': () => pagina([CAO]) },
      '/species',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Cão' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Nome comum')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp({ ...sessaoAberta(), 'GET /species?limit=50': () => ({ status: 500 }) }, '/species');

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), 'GET /species?limit=50': () => pagina([CAO, GATO]) },
      '/species',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova espécie' }));

    await expectAccessible(container);
  });
});
