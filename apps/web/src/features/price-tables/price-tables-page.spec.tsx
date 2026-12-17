import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const id = (n: number) => `0193b6a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const BALCAO = { id: id(1), name: 'Balcão', isDefault: true };
const PARCEIROS = { id: id(2), name: 'Parceiros', isDefault: false };
const exame = (n: number, code: string, name: string) => ({
  id: id(n),
  code,
  name,
  sampleTypeId: id(90),
  turnaroundHours: 24,
  urgentFactor: '1',
  isNotifiable: false,
  isActive: true,
  analytes: [],
});
const HEMO = exame(10, 'HEMO', 'Hemograma');
const GLI = exame(11, 'GLI', 'Glicose');
const item = (n: number, examId: string, price: string, validTo: string | null = null) => ({
  id: id(n),
  priceTableId: id(1),
  examId,
  price,
  validFrom: '2026-01-10T12:00:00Z',
  validTo,
});

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const PRECOS = `/price-tables/${id(1)}/items`;
const rotas = {
  ...sessaoAberta(aMe(['price_table.manage'])),
  'GET /exams?limit=50': () => pagina([HEMO, GLI]),
};

const abrirPrecos = async (user: { click: (e: Element) => Promise<void> }) => {
  await user.click(await screen.findByRole('button', { name: 'Preços de Balcão' }));
  return screen.findByRole('region', { name: 'Preços de Balcão' });
};

describe('tela de tabelas de preço', () => {
  it('lista as tabelas com a padrão indicada em texto e carrega mais', async () => {
    const { user } = renderApp(
      {
        ...rotas,
        'GET /price-tables?limit=50': () => pagina([BALCAO], id(1)),
        [`GET /price-tables?limit=50&cursor=${id(1)}`]: () => pagina([PARCEIROS]),
      },
      '/price-tables',
    );

    const tabela = await screen.findByRole('table', { name: 'Tabelas de preço' });
    expect(await within(tabela).findByRole('row', { name: /Balcão Padrão/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(await within(tabela).findByRole('row', { name: /Parceiros —/ })).toBeVisible();
  });

  it('cadastra tabela e marca como padrão ao editar', async () => {
    const { user, api } = renderApp(
      {
        ...rotas,
        'GET /price-tables?limit=50': sequence(pagina([]), pagina([PARCEIROS])),
        'POST /price-tables': () => ({ status: 201, body: PARCEIROS }),
        [`PATCH /price-tables/${id(2)}`]: () => ({
          status: 200,
          body: { ...PARCEIROS, isDefault: true },
        }),
      },
      '/price-tables',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova tabela' }));
    await user.type(screen.getByLabelText('Nome'), ' Parceiros ');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await user.click(await screen.findByRole('button', { name: 'Editar Parceiros' }));
    await user.click(screen.getByLabelText('Tabela padrão'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Nova tabela' });
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/price-tables')?.body).toEqual({
      name: 'Parceiros',
      isDefault: false,
    });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'Parceiros',
      isDefault: true,
    });
  });

  it('valida o nome antes de enviar e mostra o erro da API', async () => {
    const { user, api } = renderApp(
      {
        ...rotas,
        'GET /price-tables?limit=50': () => pagina([BALCAO]),
        'POST /price-tables': () =>
          problem(409, 'PRICE_TABLE_NAME_TAKEN', 'Já existe uma tabela com esse nome.'),
      },
      '/price-tables',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova tabela' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByLabelText('Nome')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.path === '/price-tables' && c.method === 'POST')).toBe(false);

    await user.type(screen.getByLabelText('Nome'), 'Balcão');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe uma tabela com esse nome.',
    );
  });

  it('mostra os preços vigentes em BRL e, ao desmarcar, também os encerrados', async () => {
    const { user } = renderApp(
      {
        ...rotas,
        'GET /price-tables?limit=50': () => pagina([BALCAO]),
        [`GET ${PRECOS}?limit=50`]: () => pagina([item(20, id(10), '45.90')]),
        [`GET ${PRECOS}?limit=50&current=false`]: () =>
          pagina([item(20, id(10), '45.90'), item(19, id(10), '39.00', '2026-01-10T12:00:00Z')]),
      },
      '/price-tables',
    );

    const secao = await abrirPrecos(user);
    const linha = await within(secao).findByRole('row', { name: /Hemograma R\$\s45,90 Vigente/ });
    expect(within(linha).getByText(/45,90/)).toHaveClass('num');

    await user.click(within(secao).getByLabelText('Só vigentes'));

    expect(
      await within(secao).findByRole('row', { name: /Hemograma R\$\s39,00 Encerrado/ }),
    ).toBeVisible();
  });

  it('define preço com vírgula: vai com ponto e duas casas, e explica a vigência', async () => {
    const { user, api } = renderApp(
      {
        ...rotas,
        'GET /price-tables?limit=50': () => pagina([BALCAO]),
        [`GET ${PRECOS}?limit=50`]: sequence(pagina([]), pagina([item(21, id(11), '12.50')])),
        [`POST ${PRECOS}`]: () => ({ status: 201, body: item(21, id(11), '12.50') }),
      },
      '/price-tables',
    );

    const secao = await abrirPrecos(user);
    expect(within(secao).getByText(/encerra o preço vigente do exame/)).toBeVisible();
    await user.selectOptions(await within(secao).findByLabelText('Exame'), 'GLI — Glicose');
    await user.type(within(secao).getByLabelText('Preço (R$)'), '12,5');
    await user.click(within(secao).getByRole('button', { name: 'Definir preço' }));

    expect(await within(secao).findByRole('row', { name: /Glicose R\$\s12,50/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === PRECOS)?.body).toEqual({
      examId: id(11),
      price: '12.50',
    });
  });

  it('recusa preço inválido sem enviar', async () => {
    const { user, api } = renderApp(
      {
        ...rotas,
        'GET /price-tables?limit=50': () => pagina([BALCAO]),
        [`GET ${PRECOS}?limit=50`]: () => pagina([]),
      },
      '/price-tables',
    );

    const secao = await abrirPrecos(user);
    await user.selectOptions(await within(secao).findByLabelText('Exame'), 'GLI — Glicose');
    await user.type(within(secao).getByLabelText('Preço (R$)'), '12,505');
    await user.click(within(secao).getByRole('button', { name: 'Definir preço' }));

    expect(await within(secao).findByLabelText('Preço (R$)')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(api.calls.some((c) => c.method === 'POST' && c.path === PRECOS)).toBe(false);
  });

  it('encerra um preço só depois de confirmar', async () => {
    const { user, api } = renderApp(
      {
        ...rotas,
        'GET /price-tables?limit=50': () => pagina([BALCAO]),
        [`GET ${PRECOS}?limit=50`]: sequence(pagina([item(20, id(10), '45.90')]), pagina([])),
        [`POST ${PRECOS}/${id(20)}/close`]: () => ({
          status: 200,
          body: item(20, id(10), '45.90', '2026-02-01T00:00:00Z'),
        }),
      },
      '/price-tables',
    );

    const secao = await abrirPrecos(user);
    await user.click(
      await within(secao).findByRole('button', { name: 'Encerrar preço de Hemograma' }),
    );
    await user.click(within(secao).getByRole('button', { name: 'Voltar' }));
    expect(api.calls.some((c) => c.path.endsWith('/close'))).toBe(false);

    await user.click(within(secao).getByRole('button', { name: 'Encerrar preço de Hemograma' }));
    await user.click(within(secao).getByRole('button', { name: 'Confirmar encerramento' }));

    expect(await within(secao).findByText('Nenhum preço encontrado.')).toBeVisible();
    expect(api.calls.some((c) => c.path.endsWith('/close'))).toBe(true);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp({ ...rotas, 'GET /price-tables?limit=50': () => ({ status: 500 }) }, '/price-tables');

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com os preços abertos é acessível', async () => {
    const { user, container } = renderApp(
      {
        ...rotas,
        'GET /price-tables?limit=50': () => pagina([BALCAO, PARCEIROS]),
        [`GET ${PRECOS}?limit=50`]: () => pagina([item(20, id(10), '45.90')]),
      },
      '/price-tables',
    );

    const secao = await abrirPrecos(user);
    await within(secao).findByRole('row', { name: /Hemograma/ });

    await expectAccessible(container);
  });
});
