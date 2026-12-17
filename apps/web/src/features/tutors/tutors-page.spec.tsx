import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const CLINICA_ID = '0193b6a0-0000-7000-8000-0000000000c1';

const ANA = {
  id: 't1',
  clinicId: CLINICA_ID,
  name: 'Ana Souza',
  phone: '11999990000',
  email: 'ana@mail.com',
  notes: null,
};
const BRUNO = {
  id: 't2',
  clinicId: CLINICA_ID,
  name: 'Bruno Reis',
  phone: null,
  email: null,
  notes: 'Prefere e-mail',
};
const CARLA = {
  id: 't3',
  clinicId: CLINICA_ID,
  name: 'Carla Dias',
  phone: null,
  email: null,
  notes: null,
};
const CLINICA = {
  id: CLINICA_ID,
  legalName: 'Clínica Norte Ltda',
  tradeName: 'Clínica Norte',
  cnpj: null,
  billingMode: 'CONSOLIDATED',
  defaultHeaderMode: 'LAB_DEFAULT',
  priceTableId: null,
  isActive: true,
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const CLINICAS = { 'GET /clinics?limit=50': () => pagina([CLINICA]) };
const gerente = () => sessaoAberta(aMe(['patient.read', 'patient.write', 'clinic.manage']));

describe('tela de tutores', () => {
  it('lista os tutores com telefone e e-mail e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(aMe(['patient.read'])),
        'GET /tutors?limit=50': () => pagina([ANA, BRUNO], 't2'),
        'GET /tutors?limit=50&cursor=t2': () => pagina([CARLA]),
      },
      '/tutors',
    );

    const tabela = await screen.findByRole('table', { name: 'Tutores' });
    expect(
      await within(tabela).findByRole('row', { name: /Ana Souza 11999990000 ana@mail.com/ }),
    ).toBeVisible();
    expect(within(tabela).getByRole('row', { name: /Bruno Reis — —/ })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(await within(tabela).findByText('Carla Dias')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('sem patient.write, só consulta', async () => {
    renderApp(
      {
        ...sessaoAberta(aMe(['patient.read'])),
        'GET /tutors?limit=50': () => pagina([ANA]),
      },
      '/tutors',
    );

    await screen.findByText('Ana Souza');

    expect(screen.queryByRole('button', { name: 'Novo tutor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Ana Souza' })).not.toBeInTheDocument();
  });

  it('cadastra tutor na clínica escolhida, atualiza a lista e manda campos vazios como nulo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...CLINICAS,
        'GET /tutors?limit=50': sequence(pagina([ANA]), pagina([ANA, CARLA])),
        'POST /tutors': () => ({ status: 201, body: CARLA }),
      },
      '/tutors',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo tutor' }));
    await screen.findByRole('option', { name: 'Clínica Norte' });
    await user.type(screen.getByLabelText('Nome'), ' Carla Dias ');
    await user.selectOptions(screen.getByLabelText('Clínica'), CLINICA_ID);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Carla Dias')).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/tutors')?.body).toEqual({
      name: 'Carla Dias',
      phone: null,
      email: null,
      notes: null,
      clinicId: CLINICA_ID,
    });
    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument();
  });

  it('valida no formulário antes de enviar (nome e clínica obrigatórios)', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...CLINICAS, 'GET /tutors?limit=50': () => pagina([]) },
      '/tutors',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo tutor' }));
    await screen.findByRole('option', { name: 'Clínica Norte' });
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findAllByText('Campo obrigatório.')).toHaveLength(2);
    expect(screen.getByLabelText('Nome')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Clínica')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/tutors')).toBe(false);
  });

  it('sem clinic.manage não mostra o campo Clínica e mostra o erro da API', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(aMe(['patient.read', 'patient.write'])),
        'GET /tutors?limit=50': () => pagina([ANA]),
        'POST /tutors': () => problem(422, 'CLINIC_REQUIRED', 'Informe a clínica.'),
      },
      '/tutors',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo tutor' }));
    await user.type(await screen.findByLabelText('Nome'), 'Dora');
    expect(screen.queryByLabelText('Clínica')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe a clínica.');
  });

  it('edita o tutor e envia só os campos do schema de edição (sem clínica)', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...CLINICAS,
        'GET /tutors?limit=50': sequence(pagina([ANA]), pagina([{ ...ANA, phone: '11988887777' }])),
        'PATCH /tutors/t1': () => ({ status: 200, body: { ...ANA, phone: '11988887777' } }),
      },
      '/tutors',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Ana Souza' }));
    const telefone = await screen.findByLabelText('Telefone');
    expect(screen.queryByLabelText('Clínica')).not.toBeInTheDocument();
    await user.clear(telefone);
    await user.type(telefone, '11988887777');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(
      await screen.findByRole('row', { name: /Ana Souza 11988887777 ana@mail.com/ }),
    ).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'Ana Souza',
      phone: '11988887777',
      email: 'ana@mail.com',
      notes: null,
    });
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...CLINICAS, 'GET /tutors?limit=50': () => pagina([ANA]) },
      '/tutors',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Ana Souza' }));
    await screen.findByLabelText('Telefone');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Telefone')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      { ...sessaoAberta(aMe(['patient.read'])), 'GET /tutors?limit=50': () => ({ status: 500 }) },
      '/tutors',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), ...CLINICAS, 'GET /tutors?limit=50': () => pagina([ANA, BRUNO]) },
      '/tutors',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo tutor' }));
    await screen.findByRole('option', { name: 'Clínica Norte' });

    await expectAccessible(container);
  });
});
