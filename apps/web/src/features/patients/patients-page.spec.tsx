import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const CLINICA_ID = '0193b6a0-0000-7000-8000-0000000000c1';
const CAO_ID = '0193b6a0-0000-7000-8000-0000000000e1';
const JABUTI_ID = '0193b6a0-0000-7000-8000-0000000000e2';
const ANA_ID = '0193b6a0-0000-7000-8000-0000000000f1';

const CAO = { id: CAO_ID, commonName: 'Cão', scientificName: 'Canis familiaris', isActive: true };
const JABUTI = { id: JABUTI_ID, commonName: 'Jabuti', scientificName: null, isActive: false };
const ANA = {
  id: ANA_ID,
  clinicId: CLINICA_ID,
  name: 'Ana Souza',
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
const REX = {
  id: 'p1',
  clinicId: CLINICA_ID,
  tutorId: ANA_ID,
  name: 'Rex',
  speciesId: CAO_ID,
  breed: null,
  sex: 'M',
  neutered: true,
  birthDate: '2020-03-15',
  birthDateIsEstimated: false,
  microchip: null,
  notes: null,
};
const MIA = {
  id: 'p2',
  clinicId: CLINICA_ID,
  tutorId: null,
  name: 'Mia',
  speciesId: CAO_ID,
  breed: null,
  sex: 'F',
  neutered: false,
  birthDate: '2019-01-01',
  birthDateIsEstimated: true,
  microchip: null,
  notes: null,
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const OPCOES = {
  'GET /species?limit=50': () => pagina([CAO, JABUTI]),
  'GET /tutors?limit=50': () => pagina([ANA]),
  'GET /clinics?limit=50': () => pagina([CLINICA]),
};
const gerente = () => sessaoAberta(aMe(['patient.read', 'patient.write', 'clinic.manage']));

describe('tela de pacientes', () => {
  it('lista pacientes com espécie, tutor, sexo e data (estimada) e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(aMe(['patient.read'])),
        ...OPCOES,
        'GET /patients?limit=50': () => pagina([REX], 'p1'),
        'GET /patients?limit=50&cursor=p1': () => pagina([MIA]),
      },
      '/patients',
    );

    const tabela = await screen.findByRole('table', { name: 'Pacientes' });
    expect(
      await within(tabela).findByRole('row', { name: /Rex Cão Ana Souza Macho 15\/03\/2020/ }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(
      await within(tabela).findByRole('row', { name: /Mia Cão — Fêmea 01\/01\/2019 \(estimada\)/ }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('sem patient.write, só consulta', async () => {
    renderApp(
      {
        ...sessaoAberta(aMe(['patient.read'])),
        ...OPCOES,
        'GET /patients?limit=50': () => pagina([REX]),
      },
      '/patients',
    );

    await screen.findByText('Rex');

    expect(screen.queryByRole('button', { name: 'Novo paciente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Rex' })).not.toBeInTheDocument();
  });

  it('cadastra paciente na clínica com espécie, tutor, sexo e data estimada; envia o body certo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...OPCOES,
        'GET /patients?limit=50': sequence(pagina([REX]), pagina([REX, MIA])),
        'POST /patients': () => ({ status: 201, body: MIA }),
      },
      '/patients',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo paciente' }));
    await screen.findByRole('option', { name: 'Clínica Norte' });
    await screen.findByRole('option', { name: 'Cão' });
    await user.type(screen.getByLabelText('Nome'), ' Mia ');
    await user.selectOptions(screen.getByLabelText('Clínica'), CLINICA_ID);
    await user.selectOptions(screen.getByLabelText('Espécie'), CAO_ID);
    await user.selectOptions(screen.getByLabelText('Tutor'), ANA_ID);
    await user.selectOptions(screen.getByLabelText('Sexo'), 'F');
    fireEvent.change(screen.getByLabelText('Nascimento'), { target: { value: '2019-01-01' } });
    await user.selectOptions(screen.getByLabelText('Castrado'), 'Não');
    await user.click(screen.getByLabelText('Data estimada'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Mia')).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/patients')?.body).toEqual({
      clinicId: CLINICA_ID,
      name: 'Mia',
      speciesId: CAO_ID,
      tutorId: ANA_ID,
      breed: null,
      sex: 'F',
      neutered: false,
      birthDate: '2019-01-01',
      birthDateIsEstimated: true,
      microchip: null,
    });
    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument();
  });

  it('valida no formulário antes de enviar (nome, espécie e clínica obrigatórios)', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...OPCOES, 'GET /patients?limit=50': () => pagina([]) },
      '/patients',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo paciente' }));
    await screen.findByRole('option', { name: 'Cão' });
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findAllByText('Campo obrigatório.')).toHaveLength(3);
    expect(screen.getByLabelText('Nome')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Espécie')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/patients')).toBe(false);
  });

  it('sem clinic.manage não mostra o campo Clínica e mostra o erro da API', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(aMe(['patient.read', 'patient.write'])),
        ...OPCOES,
        'GET /patients?limit=50': () => pagina([]),
        'POST /patients': () => problem(422, 'CLINIC_REQUIRED', 'Informe a clínica.'),
      },
      '/patients',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo paciente' }));
    await screen.findByRole('option', { name: 'Cão' });
    await user.type(screen.getByLabelText('Nome'), 'Mia');
    await user.selectOptions(screen.getByLabelText('Espécie'), CAO_ID);
    expect(screen.queryByLabelText('Clínica')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Informe a clínica.');
  });

  it('edita o paciente e envia só os campos do schema de edição (sem clínica; sem tutor vira nulo)', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...OPCOES,
        'GET /patients?limit=50': sequence(
          pagina([REX]),
          pagina([{ ...REX, tutorId: null, neutered: false }]),
        ),
        'PATCH /patients/p1': () => ({
          status: 200,
          body: { ...REX, tutorId: null, neutered: false },
        }),
      },
      '/patients',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Rex' }));
    expect(await screen.findByLabelText('Nome')).toHaveValue('Rex');
    expect(screen.queryByLabelText('Clínica')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Tutor'), '');
    await user.selectOptions(screen.getByLabelText('Castrado'), 'Não');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /Rex Cão — Macho 15\/03\/2020/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'Rex',
      speciesId: CAO_ID,
      tutorId: null,
      breed: null,
      sex: 'M',
      neutered: false,
      birthDate: '2020-03-15',
      birthDateIsEstimated: false,
      microchip: null,
    });
  });

  it('castrado não informado continua nulo ao editar outro campo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...OPCOES,
        'GET /patients?limit=50': () => pagina([{ ...MIA, neutered: null }]),
        'PATCH /patients/p2': () => ({ status: 200, body: { ...MIA, neutered: null } }),
      },
      '/patients',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Mia' }));
    expect(await screen.findByLabelText('Castrado')).toHaveDisplayValue('Não informado');
    await user.type(screen.getByLabelText('Raça'), 'SRD');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Novo paciente' });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      breed: 'SRD',
      neutered: null,
    });
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...OPCOES, 'GET /patients?limit=50': () => pagina([REX]) },
      '/patients',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Rex' }));
    await screen.findByLabelText('Nome');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      {
        ...sessaoAberta(aMe(['patient.read'])),
        ...OPCOES,
        'GET /patients?limit=50': () => ({ status: 500 }),
      },
      '/patients',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), ...OPCOES, 'GET /patients?limit=50': () => pagina([REX, MIA]) },
      '/patients',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo paciente' }));
    await screen.findByRole('option', { name: 'Cão' });

    await expectAccessible(container);
  });
});
