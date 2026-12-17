import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const C1 = '0193b6a0-0000-7000-8000-0000000000c1';
const C2 = '0193b6a0-0000-7000-8000-0000000000c2';
const C3 = '0193b6a0-0000-7000-8000-0000000000c3';
const F1 = '0193b6a0-0000-7000-8000-0000000000f1';
const F2 = '0193b6a0-0000-7000-8000-0000000000f2';
const F3 = '0193b6a0-0000-7000-8000-0000000000f3';
const PT1 = '0193b6a0-0000-7000-8000-0000000000b1';
const CURSOR = '0193b6a0-0000-7000-8000-0000000000e1';

const VET = {
  id: C1,
  legalName: 'Vet Centro Ltda',
  tradeName: 'Vet Centro',
  cnpj: null,
  billingMode: 'CONSOLIDATED',
  defaultHeaderMode: 'LAB_DEFAULT',
  priceTableId: null,
  isActive: true,
};
const VET_COM_TABELA = { ...VET, priceTableId: PT1 };
const PET = {
  id: C2,
  legalName: 'Pet Sul Ltda',
  tradeName: 'Pet Sul',
  cnpj: null,
  billingMode: 'BY_BRANCH',
  defaultHeaderMode: 'CLINIC_TOP',
  priceTableId: null,
  isActive: false,
};
const LESTE = {
  id: C3,
  legalName: 'Leste Ltda',
  tradeName: 'Leste',
  cnpj: null,
  billingMode: 'CONSOLIDATED',
  defaultHeaderMode: 'LAB_DEFAULT',
  priceTableId: null,
  isActive: true,
};

const CENTRO = {
  id: F1,
  clinicId: C1,
  name: 'Filial Centro',
  cnpj: null,
  address: null,
  phone: null,
  email: null,
  headerMode: null,
  isActive: true,
};
const SUL = { ...CENTRO, id: F2, clinicId: C2, name: 'Filial Sul' };
const NORTE = { ...CENTRO, id: F3, name: 'Filial Norte' };

const TABELA = { id: PT1, name: 'Padrão 2026', isDefault: true };

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const gerente = () => sessaoAberta(aMe(['clinic.manage']));
const gerenteComTabelas = () => sessaoAberta(aMe(['clinic.manage', 'price_table.manage']));

describe('tela de clínicas', () => {
  it('lista as clínicas com situação em texto e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': () => pagina([VET, PET], CURSOR),
        [`GET /clinics?limit=50&cursor=${CURSOR}`]: () => pagina([LESTE]),
      },
      '/clinics',
    );

    const tabela = await screen.findByRole('table', { name: 'Clínicas' });
    expect(
      await within(tabela).findByRole('row', { name: /Vet Centro Ltda.*Consolidado.*Ativa/ }),
    ).toBeVisible();
    expect(
      within(tabela).getByRole('row', { name: /Pet Sul Ltda.*Por filial.*Inativa/ }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(await within(tabela).findByText('Leste')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('com clinic.manage, mostra cadastro, edição e botão de filiais em cada linha', async () => {
    renderApp({ ...gerente(), 'GET /clinics?limit=50': () => pagina([VET]) }, '/clinics');

    expect(await screen.findByRole('button', { name: 'Nova clínica' })).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Editar Vet Centro' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Filiais de Vet Centro' })).toBeVisible();
  });

  it('cadastra clínica sem CNPJ e sem tabela de preço, e atualiza a lista', async () => {
    const nova = { ...LESTE, id: C3, legalName: 'Vet Norte Ltda', tradeName: 'Vet Norte' };
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': sequence(pagina([VET]), pagina([VET, nova])),
        'POST /clinics': () => ({ status: 201, body: nova }),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova clínica' }));
    await user.type(screen.getByLabelText('Razão social'), 'Vet Norte Ltda');
    await user.type(screen.getByLabelText('Nome fantasia'), 'Vet Norte');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Vet Norte')).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/clinics')?.body).toEqual({
      legalName: 'Vet Norte Ltda',
      tradeName: 'Vet Norte',
      cnpj: null,
      billingMode: 'CONSOLIDATED',
      defaultHeaderMode: 'LAB_DEFAULT',
    });
    expect(screen.queryByLabelText('Razão social')).not.toBeInTheDocument();
  });

  it('valida no formulário antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /clinics?limit=50': () => pagina([]) },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova clínica' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findAllByText('Campo obrigatório.')).toHaveLength(2);
    expect(screen.getByLabelText('Razão social')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/clinics')).toBe(false);
  });

  it('mostra o erro da API no formulário (CNPJ repetido)', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': () => pagina([VET]),
        'POST /clinics': () =>
          problem(409, 'CLINIC_CNPJ_TAKEN', 'Já existe uma clínica com esse CNPJ.'),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova clínica' }));
    await user.type(screen.getByLabelText('Razão social'), 'Vet Norte Ltda');
    await user.type(screen.getByLabelText('Nome fantasia'), 'Vet Norte');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe uma clínica com esse CNPJ.',
    );
  });

  it('edita e desativa uma clínica', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': sequence(pagina([VET]), pagina([{ ...VET, isActive: false }])),
        'PATCH /clinics/0193b6a0-0000-7000-8000-0000000000c1': () => ({
          status: 200,
          body: { ...VET, isActive: false },
        }),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Vet Centro' }));
    expect(screen.getByLabelText('Razão social')).toHaveValue('Vet Centro Ltda');
    expect(screen.getByLabelText('Faturamento')).toHaveValue('CONSOLIDATED');
    await user.click(screen.getByLabelText('Ativa'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(
      await screen.findByRole('row', { name: /Vet Centro Ltda.*Consolidado.*Inativa/ }),
    ).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      legalName: 'Vet Centro Ltda',
      tradeName: 'Vet Centro',
      cnpj: null,
      billingMode: 'CONSOLIDATED',
      defaultHeaderMode: 'LAB_DEFAULT',
      isActive: false,
    });
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /clinics?limit=50': () => pagina([VET]) },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Vet Centro' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Razão social')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp({ ...gerente(), 'GET /clinics?limit=50': () => ({ status: 500 }) }, '/clinics');

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('sem price_table.manage, não mostra tabela de preço nem consulta as tabelas', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /clinics?limit=50': () => pagina([VET_COM_TABELA]) },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Vet Centro' }));

    expect(screen.queryByLabelText('Tabela de preço')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.path.startsWith('/price-tables'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    const corpo = api.calls.find((c) => c.method === 'PATCH')?.body;
    expect(corpo).toEqual({
      legalName: 'Vet Centro Ltda',
      tradeName: 'Vet Centro',
      cnpj: null,
      billingMode: 'CONSOLIDATED',
      defaultHeaderMode: 'LAB_DEFAULT',
      isActive: true,
    });
  });

  it('com price_table.manage, troca a tabela de preço e envia priceTableId', async () => {
    const { user, api } = renderApp(
      {
        ...gerenteComTabelas(),
        'GET /clinics?limit=50': () => pagina([VET]),
        'GET /price-tables?limit=50': () => pagina([TABELA]),
        'PATCH /clinics/0193b6a0-0000-7000-8000-0000000000c1': () => ({
          status: 200,
          body: { ...VET, priceTableId: PT1 },
        }),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Vet Centro' }));
    await user.selectOptions(await screen.findByLabelText('Tabela de preço'), 'Padrão 2026');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Nova clínica' });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ priceTableId: PT1 });
  });

  it('mantém a tabela de preço já vinculada ao abrir a edição', async () => {
    const { user, api } = renderApp(
      {
        ...gerenteComTabelas(),
        'GET /clinics?limit=50': () => pagina([VET_COM_TABELA]),
        'GET /price-tables?limit=50': () => pagina([TABELA]),
        'PATCH /clinics/0193b6a0-0000-7000-8000-0000000000c1': () => ({
          status: 200,
          body: VET_COM_TABELA,
        }),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Vet Centro' }));
    expect(await screen.findByLabelText('Tabela de preço')).toHaveValue(PT1);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Nova clínica' });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ priceTableId: PT1 });
  });

  it('escolher "Sem tabela" envia priceTableId nulo', async () => {
    const { user, api } = renderApp(
      {
        ...gerenteComTabelas(),
        'GET /clinics?limit=50': () => pagina([VET_COM_TABELA]),
        'GET /price-tables?limit=50': () => pagina([TABELA]),
        'PATCH /clinics/0193b6a0-0000-7000-8000-0000000000c1': () => ({
          status: 200,
          body: { ...VET, priceTableId: null },
        }),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Vet Centro' }));
    await user.selectOptions(await screen.findByLabelText('Tabela de preço'), 'Sem tabela');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Nova clínica' });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ priceTableId: null });
  });

  it('abre as filiais da clínica certa', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': () => pagina([VET, PET]),
        'GET /clinics/0193b6a0-0000-7000-8000-0000000000c1/branches?limit=50': () =>
          pagina([CENTRO]),
        'GET /clinics/0193b6a0-0000-7000-8000-0000000000c2/branches?limit=50': () => pagina([SUL]),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Filiais de Vet Centro' }));
    const filiais = await screen.findByRole('table', { name: 'Filiais de Vet Centro' });
    expect(await within(filiais).findByText('Filial Centro')).toBeVisible();
    expect(screen.queryByText('Filial Sul')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Filiais de Pet Sul' }));
    const outras = await screen.findByRole('table', { name: 'Filiais de Pet Sul' });
    expect(await within(outras).findByText('Filial Sul')).toBeVisible();
    expect(screen.queryByText('Filial Centro')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.path === `/clinics/${C2}/branches?limit=50`)).toBe(true);
  });

  it('cadastra filial com o corpo certo e atualiza a lista', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': () => pagina([VET]),
        [`GET /clinics/${C1}/branches?limit=50`]: sequence(
          pagina([CENTRO]),
          pagina([CENTRO, NORTE]),
        ),
        [`POST /clinics/${C1}/branches`]: () => ({ status: 201, body: NORTE }),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Filiais de Vet Centro' }));
    await user.click(await screen.findByRole('button', { name: 'Nova filial' }));
    await user.type(screen.getByLabelText('Nome da filial'), 'Filial Norte');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Filial Norte')).toBeVisible();
    expect(
      api.calls.find((c) => c.method === 'POST' && c.path === `/clinics/${C1}/branches`)?.body,
    ).toEqual({
      name: 'Filial Norte',
      cnpj: null,
      address: null,
      phone: null,
      email: null,
      headerMode: null,
    });
  });

  it('endereço preenchido só em parte não envia e aponta o campo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': () => pagina([VET]),
        [`GET /clinics/${C1}/branches?limit=50`]: () => pagina([CENTRO]),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Filiais de Vet Centro' }));
    await user.click(await screen.findByRole('button', { name: 'Nova filial' }));
    await user.type(screen.getByLabelText('Nome da filial'), 'Filial Norte');
    await user.type(screen.getByLabelText('CEP'), '01310100');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByLabelText('Logradouro')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path.includes('/branches'))).toBe(false);
  });

  it('edita e desativa uma filial', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': () => pagina([VET]),
        [`GET /clinics/${C1}/branches?limit=50`]: sequence(
          pagina([CENTRO]),
          pagina([{ ...CENTRO, name: 'Filial Centro Nova', isActive: false }]),
        ),
        [`PATCH /clinics/${C1}/branches/${F1}`]: () => ({
          status: 200,
          body: { ...CENTRO, name: 'Filial Centro Nova', isActive: false },
        }),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Filiais de Vet Centro' }));
    await user.click(await screen.findByRole('button', { name: 'Editar Filial Centro' }));
    await user.clear(screen.getByLabelText('Nome da filial'));
    await user.type(screen.getByLabelText('Nome da filial'), 'Filial Centro Nova');
    await user.click(screen.getByLabelText('Ativa'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /Filial Centro Nova.*Inativa/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'Filial Centro Nova',
      cnpj: null,
      address: null,
      phone: null,
      email: null,
      headerMode: null,
      isActive: false,
    });
  });

  it('a tela com o formulário da clínica aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), 'GET /clinics?limit=50': () => pagina([VET, PET]) },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova clínica' }));

    await expectAccessible(container);
  });

  it('a tela com a seção de filiais aberta é acessível', async () => {
    const { user, container } = renderApp(
      {
        ...gerente(),
        'GET /clinics?limit=50': () => pagina([VET, PET]),
        [`GET /clinics/${C1}/branches?limit=50`]: () => pagina([CENTRO]),
      },
      '/clinics',
    );

    await user.click(await screen.findByRole('button', { name: 'Filiais de Vet Centro' }));
    await screen.findByText('Filial Centro');

    await expectAccessible(container);
  });
});
