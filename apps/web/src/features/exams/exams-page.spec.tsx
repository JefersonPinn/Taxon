import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const T_SANGUE = '0193b6a0-0000-7000-8000-0000000000d1';
const A_HT = '0193b6a0-0000-7000-8000-0000000000e1';
const A_HGB = '0193b6a0-0000-7000-8000-0000000000e2';
const A_VCM = '0193b6a0-0000-7000-8000-0000000000e3';
const A_GLI = '0193b6a0-0000-7000-8000-0000000000e4';
const E_HEMO = '0193b6a0-0000-7000-8000-0000000000f1';
const E_GLI = '0193b6a0-0000-7000-8000-0000000000f2';

const SANGUE = {
  id: T_SANGUE,
  name: 'Sangue total EDTA',
  container: 'Tubo roxo',
  instructions: null,
  isActive: true,
};

const analito = (id: string, code: string, name: string) => ({
  id,
  code,
  name,
  unit: null,
  resultType: 'NUMERIC',
  decimals: 2,
  methodology: null,
  qualitativeOptions: null,
  formula: null,
  isNotifiable: false,
  isActive: true,
});
const HT = analito(A_HT, 'HT', 'Hematócrito');
const HGB = analito(A_HGB, 'HGB', 'Hemoglobina');
const VCM = analito(A_VCM, 'VCM', 'VCM');
const GLI = analito(A_GLI, 'GLI', 'Glicose');

const HEMO = {
  id: E_HEMO,
  code: 'HEMO',
  name: 'Hemograma',
  sampleTypeId: T_SANGUE,
  turnaroundHours: 24,
  urgentFactor: '1.50',
  isNotifiable: false,
  isActive: true,
  analytes: [
    { analyteId: A_HGB, code: 'HGB', name: 'Hemoglobina', section: 'Eritrócitos' },
    { analyteId: A_HT, code: 'HT', name: 'Hematócrito', section: null },
  ],
};
const GLICOSE = {
  id: E_GLI,
  code: 'GLI',
  name: 'Glicose',
  sampleTypeId: T_SANGUE,
  turnaroundHours: 48,
  urgentFactor: '1',
  isNotifiable: true,
  isActive: false,
  analytes: [{ analyteId: A_GLI, code: 'GLI', name: 'Glicose', section: null }],
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const apoio = {
  'GET /sample-types?limit=50': () => pagina([SANGUE]),
  'GET /analytes?limit=50': () => pagina([HT, HGB, VCM, GLI]),
};

const gerente = () => sessaoAberta(aMe(['catalog.manage']));

describe('tela de exames', () => {
  it('lista os exames com tipo de amostra pelo nome, prazo e situação em texto; carrega mais', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(),
        ...apoio,
        'GET /exams?limit=50': () => pagina([HEMO], E_HEMO),
        [`GET /exams?limit=50&cursor=${E_HEMO}`]: () => pagina([GLICOSE]),
      },
      '/exams',
    );

    const tabela = await screen.findByRole('table', { name: 'Exames' });
    expect(
      await within(tabela).findByRole('row', {
        name: /HEMO Hemograma Sangue total EDTA 24 h 2 Ativo/,
      }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(
      await within(tabela).findByRole('row', {
        name: /GLI Glicose Sangue total EDTA 48 h 1 Inativo/,
      }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('sem catalog.manage só consulta', async () => {
    renderApp(
      { ...sessaoAberta(aMe([])), ...apoio, 'GET /exams?limit=50': () => pagina([HEMO]) },
      '/exams',
    );

    await screen.findByText('Hemograma');

    expect(screen.queryByRole('button', { name: 'Novo exame' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Hemograma' })).not.toBeInTheDocument();
  });

  it('cadastra exame com analitos na ordem da lista e código em maiúsculas', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...apoio,
        'GET /exams?limit=50': sequence(pagina([]), pagina([HEMO])),
        'POST /exams': () => ({ status: 201, body: HEMO }),
      },
      '/exams',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo exame' }));
    await user.type(screen.getByLabelText('Código'), 'hemo');
    await user.type(screen.getByLabelText('Nome'), 'Hemograma');
    await user.selectOptions(screen.getByLabelText('Tipo de amostra'), 'Sangue total EDTA');
    await user.type(screen.getByLabelText('Prazo (horas)'), '24');
    await user.click(screen.getByLabelText('Hemoglobina'));
    await user.click(screen.getByLabelText('Hematócrito'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /HEMO Hemograma/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/exams')?.body).toEqual({
      code: 'HEMO',
      name: 'Hemograma',
      sampleTypeId: T_SANGUE,
      turnaroundHours: 24,
      urgentFactor: '1',
      isNotifiable: false,
      analytes: [
        { analyteId: A_HT, section: null },
        { analyteId: A_HGB, section: null },
      ],
    });
    expect(screen.queryByLabelText('Código')).not.toBeInTheDocument();
  });

  it('valida no formulário antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...apoio, 'GET /exams?limit=50': () => pagina([]) },
      '/exams',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo exame' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Selecione um tipo de amostra.')).toBeVisible();
    expect(screen.getByText('Selecione ao menos um analito.')).toBeVisible();
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/exams')).toBe(false);
  });

  it('mostra o erro da API no formulário (código repetido)', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        ...apoio,
        'GET /exams?limit=50': () => pagina([]),
        'POST /exams': () => problem(409, 'EXAM_CODE_TAKEN', 'Já existe um exame com esse código.'),
      },
      '/exams',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo exame' }));
    await user.type(screen.getByLabelText('Código'), 'HEMO');
    await user.type(screen.getByLabelText('Nome'), 'Hemograma');
    await user.selectOptions(screen.getByLabelText('Tipo de amostra'), 'Sangue total EDTA');
    await user.type(screen.getByLabelText('Prazo (horas)'), '24');
    await user.click(screen.getByLabelText('Hematócrito'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe um exame com esse código.',
    );
  });

  it('edita o exame mantendo a ordem da composição e as seções; pode desativar', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...apoio,
        'GET /exams?limit=50': sequence(
          pagina([HEMO]),
          pagina([{ ...HEMO, name: 'Hemograma completo', isActive: false }]),
        ),
        [`PATCH /exams/${E_HEMO}`]: () => ({
          status: 200,
          body: { ...HEMO, name: 'Hemograma completo', isActive: false },
        }),
      },
      '/exams',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Hemograma' }));
    expect(screen.getByLabelText('Código')).toHaveValue('HEMO');
    expect(screen.getByLabelText('Fator de urgência')).toHaveValue('1,50');
    await user.clear(screen.getByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), 'Hemograma completo');
    await user.click(screen.getByLabelText('Ativo'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(
      await screen.findByRole('row', {
        name: /HEMO Hemograma completo Sangue total EDTA 24 h 2 Inativo/,
      }),
    ).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      code: 'HEMO',
      name: 'Hemograma completo',
      sampleTypeId: T_SANGUE,
      turnaroundHours: 24,
      urgentFactor: '1.50',
      isNotifiable: false,
      isActive: false,
      analytes: [
        { analyteId: A_HGB, section: 'Eritrócitos' },
        { analyteId: A_HT, section: null },
      ],
    });
  });

  it('analito que só vem na segunda página da lista continua na composição ao salvar', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /sample-types?limit=50': () => pagina([SANGUE]),
        'GET /analytes?limit=50': () => pagina([HGB, VCM], A_VCM),
        [`GET /analytes?limit=50&cursor=${A_VCM}`]: () => pagina([HT, GLI]),
        'GET /exams?limit=50': () => pagina([HEMO]),
        [`PATCH /exams/${E_HEMO}`]: () => ({ status: 200, body: HEMO }),
      },
      '/exams',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Hemograma' }));
    expect(await screen.findByLabelText('Hematócrito')).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Novo exame' });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      analytes: [
        { analyteId: A_HGB, section: 'Eritrócitos' },
        { analyteId: A_HT, section: null },
      ],
    });
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...apoio, 'GET /exams?limit=50': () => pagina([HEMO]) },
      '/exams',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Hemograma' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Código')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      { ...sessaoAberta(), ...apoio, 'GET /exams?limit=50': () => ({ status: 500 }) },
      '/exams',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), ...apoio, 'GET /exams?limit=50': () => pagina([HEMO]) },
      '/exams',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo exame' }));

    await expectAccessible(container);
  });
});
