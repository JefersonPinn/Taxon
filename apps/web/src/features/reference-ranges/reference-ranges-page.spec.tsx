import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const A_HB = '0193b6a0-0000-7000-8000-0000000000b1';
const A_PARASITAS = '0193b6a0-0000-7000-8000-0000000000b2';
const S_CAO = '0193b6a0-0000-7000-8000-0000000000c1';
const S_GATO = '0193b6a0-0000-7000-8000-0000000000c2';

const analito = (id: string, code: string, name: string, resultType: string) => ({
  id,
  code,
  name,
  unit: null,
  resultType,
  decimals: 1,
  methodology: null,
  qualitativeOptions: null,
  formula: null,
  isNotifiable: false,
  isActive: true,
});
const ANALITOS = [
  analito(A_HB, 'HB', 'Hemoglobina', 'NUMERIC'),
  analito(A_PARASITAS, 'PARASITAS', 'Hemoparasitas', 'QUALITATIVE'),
];
const ESPECIES = [
  { id: S_CAO, commonName: 'Cão', scientificName: null, isActive: true },
  { id: S_GATO, commonName: 'Gato', scientificName: null, isActive: true },
];

const VIGENTE = {
  id: 'r1',
  analyteId: A_HB,
  speciesId: S_CAO,
  sex: 'ANY',
  minAgeMonths: 12,
  maxAgeMonths: null,
  criticalMin: '5',
  optimalMin: '12.5',
  optimalMax: '18',
  criticalMax: '22',
  referenceText: null,
  validFrom: '2026-01-10T12:00:00Z',
  validTo: null,
};
const ENCERRADA = {
  ...VIGENTE,
  id: 'r0',
  sex: 'F',
  minAgeMonths: null,
  maxAgeMonths: 12,
  optimalMin: '11',
  validTo: '2026-01-10T12:00:00Z',
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const cadastros = {
  'GET /analytes?limit=50': () => pagina(ANALITOS),
  'GET /species?limit=50': () => pagina(ESPECIES),
};

const gestor = () => sessaoAberta(aMe(['reference_range.manage']));

describe('tela de faixas de referência', () => {
  it('lista as faixas vigentes com nomes, idade, limites em pt-BR e vigência em texto', async () => {
    renderApp(
      {
        ...sessaoAberta(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => pagina([VIGENTE]),
      },
      '/reference-ranges',
    );

    const tabela = await screen.findByRole('table', { name: 'Faixas de referência' });
    const linha = await within(tabela).findByRole('row', {
      name: /Hemoglobina Cão Qualquer a partir de 12 meses 5 12,5 18 22 — Vigente/,
    });
    expect(within(linha).getByText('12,5')).toHaveClass('num');
  });

  it('filtra por analito e mostra também as encerradas ao desmarcar "Só vigentes"', async () => {
    const { user } = renderApp(
      {
        ...sessaoAberta(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => pagina([VIGENTE]),
        [`GET /reference-ranges?limit=50&analyteId=${A_HB}&current=true`]: () => pagina([VIGENTE]),
        [`GET /reference-ranges?limit=50&analyteId=${A_HB}`]: () => pagina([VIGENTE, ENCERRADA]),
      },
      '/reference-ranges',
    );

    await screen.findByRole('row', { name: /Vigente/ });
    await user.selectOptions(screen.getByLabelText('Filtrar por analito'), 'HB — Hemoglobina');
    await user.click(screen.getByLabelText('Só vigentes'));

    expect(
      await screen.findByRole('row', {
        name: /Hemoglobina Cão Fêmea menos de 12 meses .* Encerrada/,
      }),
    ).toBeVisible();
  });

  it('sem reference_range.manage, só consulta', async () => {
    renderApp(
      {
        ...sessaoAberta(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => pagina([VIGENTE]),
      },
      '/reference-ranges',
    );

    await screen.findByRole('row', { name: /Vigente/ });

    expect(screen.queryByRole('button', { name: 'Nova faixa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nova versão/ })).not.toBeInTheDocument();
  });

  it('cadastra faixa: só analito numérico ou calculado, vírgula vira ponto e vazio vira nulo', async () => {
    const { user, api } = renderApp(
      {
        ...gestor(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': sequence(pagina([]), pagina([VIGENTE])),
        'POST /reference-ranges': () => ({ status: 201, body: VIGENTE }),
      },
      '/reference-ranges',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova faixa' }));
    const form = screen.getByRole('form', { name: 'Nova faixa' });
    expect(within(form).getByText(/encerra as faixas vigentes que ela substitui/)).toBeVisible();
    const analitos = within(form).getByLabelText('Analito');
    expect(within(analitos).queryByRole('option', { name: /PARASITAS/ })).not.toBeInTheDocument();
    await user.selectOptions(analitos, 'HB — Hemoglobina');
    await user.selectOptions(within(form).getByLabelText('Espécie'), 'Cão');
    await user.type(within(form).getByLabelText('A partir de (meses)'), '12');
    await user.type(within(form).getByLabelText('Crítico mínimo'), '5');
    await user.type(within(form).getByLabelText('Ótimo mínimo'), '12,5');
    await user.type(within(form).getByLabelText('Ótimo máximo'), '18');
    await user.click(within(form).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /Vigente/ })).toBeVisible();
    expect(
      api.calls.find((c) => c.method === 'POST' && c.path === '/reference-ranges')?.body,
    ).toEqual({
      analyteId: A_HB,
      speciesId: S_CAO,
      sex: 'ANY',
      minAgeMonths: 12,
      maxAgeMonths: null,
      criticalMin: '5',
      optimalMin: '12.5',
      optimalMax: '18',
      criticalMax: null,
      referenceText: null,
    });
  });

  it('valida no formulário com as regras do shared, apontando o campo', async () => {
    const { user, api } = renderApp(
      {
        ...gestor(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => pagina([]),
      },
      '/reference-ranges',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova faixa' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByLabelText('Analito')).toHaveAttribute('aria-invalid', 'true');

    await user.selectOptions(screen.getByLabelText('Analito'), 'HB — Hemoglobina');
    await user.selectOptions(screen.getByLabelText('Espécie'), 'Gato');
    await user.type(screen.getByLabelText('Ótimo mínimo'), '9');
    await user.type(screen.getByLabelText('Ótimo máximo'), '8');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText(/Os limites devem crescer/)).toBeVisible();
    expect(screen.getByLabelText('Crítico mínimo')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/reference-ranges')).toBe(
      false,
    );
  });

  it('nova versão parte da faixa vigente; a vigência é encerrada pela API', async () => {
    const { user, api } = renderApp(
      {
        ...gestor(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => pagina([VIGENTE]),
        'POST /reference-ranges': () => ({ status: 201, body: { ...VIGENTE, id: 'r2' } }),
      },
      '/reference-ranges',
    );

    await user.click(
      await screen.findByRole('button', {
        name: 'Nova versão da faixa de Hemoglobina (Cão, Qualquer)',
      }),
    );
    expect(screen.getByLabelText('Ótimo mínimo')).toHaveValue('12,5');
    await user.clear(screen.getByLabelText('Crítico máximo'));
    await user.type(screen.getByLabelText('Crítico máximo'), '25');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await screen.findByRole('button', { name: 'Nova faixa' });
    expect(
      api.calls.find((c) => c.method === 'POST' && c.path === '/reference-ranges')?.body,
    ).toMatchObject({
      analyteId: A_HB,
      speciesId: S_CAO,
      minAgeMonths: 12,
      optimalMin: '12.5',
      criticalMax: '25',
    });
  });

  it('mostra o erro da API no formulário', async () => {
    const { user } = renderApp(
      {
        ...gestor(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => pagina([]),
        'POST /reference-ranges': () =>
          problem(
            422,
            'RANGE_ANALYTE_NOT_NUMERIC',
            'Faixa de referência só se aplica a analito numérico ou calculado.',
          ),
      },
      '/reference-ranges',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova faixa' }));
    await user.selectOptions(screen.getByLabelText('Analito'), 'HB — Hemoglobina');
    await user.selectOptions(screen.getByLabelText('Espécie'), 'Cão');
    await user.type(screen.getByLabelText('Texto de referência'), 'Negativo');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Faixa de referência só se aplica a analito numérico ou calculado.',
    );
  });

  it('cancelar fecha o formulário sem enviar', async () => {
    const { user, api } = renderApp(
      {
        ...gestor(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => pagina([]),
      },
      '/reference-ranges',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova faixa' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/reference-ranges')).toBe(
      false,
    );
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      {
        ...sessaoAberta(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => ({ status: 500 }),
      },
      '/reference-ranges',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      {
        ...gestor(),
        ...cadastros,
        'GET /reference-ranges?limit=50&current=true': () => pagina([VIGENTE]),
      },
      '/reference-ranges',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova faixa' }));

    await expectAccessible(container);
  });
});
