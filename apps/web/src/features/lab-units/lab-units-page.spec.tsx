import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const CENTRAL = {
  id: 'l1',
  code: 'CEN',
  name: 'Central',
  cnpj: null,
  crmvRegistration: null,
  address: {
    cep: '01310100',
    street: 'Av. Paulista',
    number: '1000',
    complement: null,
    district: 'Bela Vista',
    city: 'São Paulo',
    uf: 'SP',
  },
  phone: '1133334444',
  isActive: true,
};
const FILIAL = {
  id: 'l2',
  code: 'FIL',
  name: 'Filial',
  cnpj: null,
  crmvRegistration: null,
  address: null,
  phone: null,
  isActive: false,
};
const NORTE = { ...FILIAL, id: 'l3', code: 'NOR', name: 'Norte' };

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const gerente = () => sessaoAberta(aMe(['lab_unit.manage']));

describe('tela de unidades', () => {
  it('lista as unidades com status em texto e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(),
        'GET /lab-units?limit=50': () => pagina([CENTRAL], 'l1'),
        'GET /lab-units?limit=50&cursor=l1': () => pagina([FILIAL]),
      },
      '/lab-units',
    );

    const tabela = await screen.findByRole('table', { name: 'Unidades' });
    expect(
      await within(tabela).findByRole('row', {
        name: /CEN Central São Paulo\/SP 1133334444 Ativa/,
      }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(await within(tabela).findByText('Filial')).toBeVisible();
    expect(within(tabela).getByRole('row', { name: /FIL Filial .*Inativa/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('sem lab_unit.manage, não mostra ações de cadastro', async () => {
    renderApp(
      { ...sessaoAberta(), 'GET /lab-units?limit=50': () => pagina([CENTRAL]) },
      '/lab-units',
    );

    await screen.findByText('Central');

    expect(screen.queryByRole('button', { name: 'Nova unidade' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Central' })).not.toBeInTheDocument();
  });

  it('cadastra unidade e atualiza a lista; código vai em maiúsculas e vazios viram nulos', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /lab-units?limit=50': sequence(pagina([CENTRAL]), pagina([CENTRAL, NORTE])),
        'POST /lab-units': () => ({ status: 201, body: NORTE }),
      },
      '/lab-units',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova unidade' }));
    await user.type(screen.getByLabelText('Código'), 'nor');
    await user.type(screen.getByLabelText('Nome'), ' Norte ');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Norte')).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/lab-units')?.body).toEqual({
      code: 'NOR',
      name: 'Norte',
      cnpj: null,
      crmvRegistration: null,
      address: null,
      phone: null,
    });
    expect(screen.queryByLabelText('Código')).not.toBeInTheDocument();
  });

  it('valida no formulário antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /lab-units?limit=50': () => pagina([]) },
      '/lab-units',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova unidade' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Campo obrigatório.')).toBeVisible();
    expect(screen.getByLabelText('Nome')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/lab-units')).toBe(false);
  });

  it('mostra o erro da API no formulário (código repetido)', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        'GET /lab-units?limit=50': () => pagina([CENTRAL]),
        'POST /lab-units': () =>
          problem(409, 'LAB_UNIT_CODE_TAKEN', 'Já existe uma unidade com esse código.'),
      },
      '/lab-units',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova unidade' }));
    await user.type(screen.getByLabelText('Código'), 'cen');
    await user.type(screen.getByLabelText('Nome'), 'Outra');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe uma unidade com esse código.',
    );
  });

  it('edita e desativa uma unidade sem permitir trocar o código', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /lab-units?limit=50': sequence(
          pagina([CENTRAL]),
          pagina([{ ...CENTRAL, isActive: false }]),
        ),
        'PATCH /lab-units/l1': () => ({ status: 200, body: { ...CENTRAL, isActive: false } }),
      },
      '/lab-units',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Central' }));
    expect(screen.queryByLabelText('Código')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Telefone')).toHaveValue('1133334444');
    await user.click(screen.getByLabelText('Ativa'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /CEN Central .* Inativa/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'Central',
      cnpj: null,
      crmvRegistration: null,
      address: CENTRAL.address,
      phone: '1133334444',
      isActive: false,
    });
  });

  it('edita o endereço da unidade', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /lab-units?limit=50': () => pagina([CENTRAL]),
        'PATCH /lab-units/l1': () => ({ status: 200, body: CENTRAL }),
      },
      '/lab-units',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Central' }));
    const endereco = screen.getByRole('group', { name: 'Endereço' });
    expect(within(endereco).getByLabelText('Logradouro')).toHaveValue('Av. Paulista');
    await user.type(within(endereco).getByLabelText('Complemento'), 'Sala 2');
    await user.clear(within(endereco).getByLabelText('CEP'));
    await user.type(within(endereco).getByLabelText('CEP'), '01310-200');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Nova unidade' });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      address: { ...CENTRAL.address, cep: '01310200', complement: 'Sala 2' },
    });
  });

  it('endereço começado exige os campos obrigatórios', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /lab-units?limit=50': () => pagina([]) },
      '/lab-units',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova unidade' }));
    await user.type(screen.getByLabelText('Código'), 'nor');
    await user.type(screen.getByLabelText('Nome'), 'Norte');
    await user.type(screen.getByLabelText('CEP'), '01310100');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByLabelText('Logradouro')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/lab-units')).toBe(false);
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /lab-units?limit=50': () => pagina([CENTRAL]) },
      '/lab-units',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Central' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      { ...sessaoAberta(), 'GET /lab-units?limit=50': () => ({ status: 500 }) },
      '/lab-units',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), 'GET /lab-units?limit=50': () => pagina([CENTRAL, FILIAL]) },
      '/lab-units',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova unidade' }));

    await expectAccessible(container);
  });
});
