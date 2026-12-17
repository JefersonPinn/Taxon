import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const HB = {
  id: 'a1',
  code: 'HB',
  name: 'Hemoglobina',
  unit: 'g/dL',
  resultType: 'NUMERIC',
  decimals: 1,
  methodology: null,
  qualitativeOptions: null,
  formula: null,
  isNotifiable: false,
  isActive: true,
};
const VCM = {
  ...HB,
  id: 'a2',
  code: 'VCM',
  name: 'VCM',
  unit: 'fL',
  resultType: 'CALCULATED',
  formula: '{HT} * 10 / {HE}',
};
const PARASITAS = {
  ...HB,
  id: 'a3',
  code: 'PARASITAS',
  name: 'Pesquisa de hemoparasitas',
  unit: null,
  resultType: 'QUALITATIVE',
  decimals: 0,
  qualitativeOptions: [
    { label: 'Negativo', isNormal: true },
    { label: 'Positivo', isNormal: false },
  ],
  isActive: false,
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const gerente = () => sessaoAberta(aMe(['catalog.manage']));

const postDe = (calls: readonly { method: string; path: string; body: unknown }[]) =>
  calls.find((c) => c.method === 'POST' && c.path === '/analytes')?.body;

describe('tela de analitos', () => {
  it('lista código, nome, tipo e status em texto e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(),
        'GET /analytes?limit=50': () => pagina([HB, VCM], 'a2'),
        'GET /analytes?limit=50&cursor=a2': () => pagina([PARASITAS]),
      },
      '/analytes',
    );

    const tabela = await screen.findByRole('table', { name: 'Analitos' });
    expect(
      await within(tabela).findByRole('row', { name: /HB Hemoglobina Numérico g\/dL Ativo/ }),
    ).toBeVisible();
    expect(within(tabela).getByRole('row', { name: /VCM VCM Calculado fL Ativo/ })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(
      await within(tabela).findByRole('row', {
        name: /PARASITAS Pesquisa de hemoparasitas Qualitativo — Inativo/,
      }),
    ).toBeVisible();
  });

  it('sem catalog.manage, só consulta', async () => {
    renderApp({ ...sessaoAberta(), 'GET /analytes?limit=50': () => pagina([HB]) }, '/analytes');

    await screen.findByText('Hemoglobina');

    expect(screen.queryByRole('button', { name: 'Novo analito' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar HB' })).not.toBeInTheDocument();
  });

  it('cadastra analito numérico com código normalizado e só os campos do tipo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /analytes?limit=50': sequence(pagina([]), pagina([HB])),
        'POST /analytes': () => ({ status: 201, body: HB }),
      },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo analito' }));
    await user.type(screen.getByLabelText('Código'), ' hb ');
    await user.type(screen.getByLabelText('Nome'), 'Hemoglobina');
    await user.type(screen.getByLabelText('Unidade'), 'g/dL');
    await user.clear(screen.getByLabelText('Casas decimais'));
    await user.type(screen.getByLabelText('Casas decimais'), '1');
    expect(screen.queryByLabelText('Fórmula')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Hemoglobina')).toBeVisible();
    expect(postDe(api.calls)).toEqual({
      code: 'HB',
      name: 'Hemoglobina',
      resultType: 'NUMERIC',
      unit: 'g/dL',
      decimals: 1,
      methodology: null,
      isNotifiable: false,
    });
  });

  it('a fórmula é conferida enquanto se digita, com o parser da DSL do shared', async () => {
    const { user } = renderApp(
      { ...gerente(), 'GET /analytes?limit=50': () => pagina([]) },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo analito' }));
    await user.selectOptions(screen.getByLabelText('Tipo de resultado'), 'Calculado');
    await user.type(screen.getByLabelText('Código'), 'VCM');
    const formula = screen.getByLabelText('Fórmula');

    await user.type(formula, '{{HT} * 10 /');
    expect(screen.getByRole('status')).toHaveTextContent(
      'A fórmula tem um erro de sintaxe na posição 11.',
    );

    await user.type(formula, ' {{HE}');
    expect(screen.getByRole('status')).toHaveTextContent('Fórmula válida. Usa: HT, HE.');
  });

  it('cadastra analito calculado com a fórmula e sem opções qualitativas', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /analytes?limit=50': sequence(pagina([]), pagina([VCM])),
        'POST /analytes': () => ({ status: 201, body: VCM }),
      },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo analito' }));
    await user.selectOptions(screen.getByLabelText('Tipo de resultado'), 'Calculado');
    await user.type(screen.getByLabelText('Código'), 'VCM');
    await user.type(screen.getByLabelText('Nome'), 'VCM');
    await user.type(screen.getByLabelText('Unidade'), 'fL');
    await user.type(screen.getByLabelText('Fórmula'), '{{HT} * 10 / {{HE}');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /VCM VCM Calculado/ })).toBeVisible();
    expect(postDe(api.calls)).toEqual({
      code: 'VCM',
      name: 'VCM',
      resultType: 'CALCULATED',
      unit: 'fL',
      decimals: 2,
      methodology: null,
      isNotifiable: false,
      formula: '{HT} * 10 / {HE}',
    });
  });

  it('não envia fórmula com erro nem fórmula que usa o próprio analito', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /analytes?limit=50': () => pagina([]) },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo analito' }));
    await user.selectOptions(screen.getByLabelText('Tipo de resultado'), 'Calculado');
    await user.type(screen.getByLabelText('Código'), 'VCM');
    await user.type(screen.getByLabelText('Nome'), 'VCM');
    await user.type(screen.getByLabelText('Fórmula'), '{{VCM} * 2');
    expect(screen.getByRole('status')).toHaveTextContent(
      'A fórmula não pode usar o próprio analito.',
    );
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByLabelText('Fórmula')).toHaveAttribute('aria-invalid', 'true');
    expect(postDe(api.calls)).toBeUndefined();
  });

  it('cadastra analito qualitativo com as opções e qual é normal', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /analytes?limit=50': sequence(pagina([]), pagina([PARASITAS])),
        'POST /analytes': () => ({ status: 201, body: PARASITAS }),
      },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo analito' }));
    await user.selectOptions(screen.getByLabelText('Tipo de resultado'), 'Qualitativo');
    await user.type(screen.getByLabelText('Código'), 'PARASITAS');
    await user.type(screen.getByLabelText('Nome'), 'Pesquisa de hemoparasitas');
    expect(screen.queryByLabelText('Unidade')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Opção 1'), 'Negativo');
    await user.click(screen.getByLabelText('Opção 1 é normal'));
    await user.click(screen.getByRole('button', { name: 'Adicionar opção' }));
    await user.type(screen.getByLabelText('Opção 2'), 'Positivo');
    await user.click(screen.getByRole('button', { name: 'Adicionar opção' }));
    await user.click(screen.getByRole('button', { name: 'Remover opção 3' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Pesquisa de hemoparasitas')).toBeVisible();
    expect(postDe(api.calls)).toEqual({
      code: 'PARASITAS',
      name: 'Pesquisa de hemoparasitas',
      resultType: 'QUALITATIVE',
      methodology: null,
      isNotifiable: false,
      qualitativeOptions: [
        { label: 'Negativo', isNormal: true },
        { label: 'Positivo', isNormal: false },
      ],
    });
  });

  it('valida no formulário antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /analytes?limit=50': () => pagina([]) },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo analito' }));
    await user.type(screen.getByLabelText('Código'), '1HB');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByLabelText('Código')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Nome')).toHaveAttribute('aria-invalid', 'true');
    expect(postDe(api.calls)).toBeUndefined();
  });

  it('na edição, código e tipo ficam fixos e só vão os campos do tipo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /analytes?limit=50': sequence(
          pagina([PARASITAS]),
          pagina([{ ...PARASITAS, isActive: true }]),
        ),
        'PATCH /analytes/a3': () => ({ status: 200, body: { ...PARASITAS, isActive: true } }),
      },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar PARASITAS' }));
    const form = screen.getByRole('form', { name: 'Editar analito' });
    expect(screen.queryByLabelText('Código')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Tipo de resultado')).not.toBeInTheDocument();
    expect(within(form).getByText('PARASITAS · Qualitativo')).toBeVisible();
    expect(screen.getByLabelText('Opção 2')).toHaveValue('Positivo');
    await user.click(screen.getByLabelText('Ativo'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /PARASITAS .* Ativo/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'Pesquisa de hemoparasitas',
      methodology: null,
      isNotifiable: false,
      isActive: true,
      qualitativeOptions: [
        { label: 'Negativo', isNormal: true },
        { label: 'Positivo', isNormal: false },
      ],
    });
  });

  it('edita a fórmula de um analito calculado', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        'GET /analytes?limit=50': () => pagina([VCM]),
        'PATCH /analytes/a2': () => ({ status: 200, body: VCM }),
      },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar VCM' }));
    const formula = screen.getByLabelText('Fórmula');
    expect(formula).toHaveValue('{HT} * 10 / {HE}');
    await user.clear(formula);
    await user.type(formula, '{{HT} / {{HE} * 10');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Novo analito' });
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      name: 'VCM',
      methodology: null,
      isNotifiable: false,
      isActive: true,
      unit: 'fL',
      decimals: 1,
      formula: '{HT} / {HE} * 10',
    });
  });

  it('mostra o erro da API no formulário', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        'GET /analytes?limit=50': () => pagina([HB]),
        'POST /analytes': () =>
          problem(409, 'ANALYTE_CODE_TAKEN', 'Já existe um analito com esse código.'),
      },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo analito' }));
    await user.type(screen.getByLabelText('Código'), 'HB');
    await user.type(screen.getByLabelText('Nome'), 'Hemoglobina');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe um analito com esse código.',
    );
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), 'GET /analytes?limit=50': () => pagina([HB]) },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Editar HB' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      { ...sessaoAberta(), 'GET /analytes?limit=50': () => ({ status: 500 }) },
      '/analytes',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário de calculado aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), 'GET /analytes?limit=50': () => pagina([HB, VCM, PARASITAS]) },
      '/analytes',
    );

    await user.click(await screen.findByRole('button', { name: 'Novo analito' }));
    await user.selectOptions(screen.getByLabelText('Tipo de resultado'), 'Calculado');

    await expectAccessible(container);
  });
});
