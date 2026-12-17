import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const MEMBRO_ANA = '0193b6a0-0000-7000-8000-0000000000c1';
const MEMBRO_BIA = '0193b6a0-0000-7000-8000-0000000000c2';

const ANA = {
  membershipId: MEMBRO_ANA,
  userId: 'u-ana',
  name: 'Ana Souza',
  email: 'ana@lab.com',
  memberType: 'LAB',
  status: 'ATIVO',
};
const BIA = {
  membershipId: MEMBRO_BIA,
  userId: 'u1',
  name: 'Bia Lima',
  email: 'bia@lab.com',
  memberType: 'LAB',
  status: 'ATIVO',
};

const CRED_ANA = {
  id: 'c1',
  membershipId: MEMBRO_ANA,
  userId: 'u-ana',
  userName: 'Ana Souza',
  council: 'CRMV',
  uf: 'SP',
  number: '12345',
  title: null,
  status: 'PENDENTE',
  verifiedAt: null,
  validUntil: null,
};
const CRED_ANA_VERIFICADA = {
  ...CRED_ANA,
  status: 'VERIFICADA',
  verifiedAt: '2026-12-01T12:00:00Z',
};
const CRED_ANA_SUSPENSA = { ...CRED_ANA_VERIFICADA, status: 'SUSPENSA' };
const CRED_BIA = {
  id: 'c2',
  membershipId: MEMBRO_BIA,
  userId: 'u1',
  userName: 'Bia Lima',
  council: 'CRMV',
  uf: 'RJ',
  number: '999',
  title: null,
  status: 'VERIFICADA',
  verifiedAt: '2026-01-10T12:00:00Z',
  validUntil: '2027-12-31',
};

const pagina = (items: unknown[], nextCursor: string | null = null) => ({
  status: 200,
  body: { items, nextCursor },
});

const gerente = () => sessaoAberta(aMe(['credential.verify', 'user.manage']));
const usuarios = { 'GET /users?limit=50': () => pagina([ANA, BIA]) };

describe('tela de credenciais', () => {
  it('lista as credenciais com situação em texto e carrega mais por cursor', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        ...usuarios,
        'GET /credentials?limit=50': () => pagina([CRED_ANA], 'c1'),
        'GET /credentials?limit=50&cursor=c1': () => pagina([CRED_BIA]),
      },
      '/credentials',
    );

    const tabela = await screen.findByRole('table', { name: 'Credenciais' });
    expect(
      await within(tabela).findByRole('row', {
        name: /Ana Souza CRMV\/SP 12345 Sem validade Pendente/,
      }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(
      await within(tabela).findByRole('row', { name: /Bia Lima CRMV\/RJ 999 .* Verificada/ }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('sem user.manage não mostra o cadastro, mas mostra o nome do profissional', async () => {
    renderApp(
      {
        ...sessaoAberta(aMe(['credential.verify'])),
        'GET /credentials?limit=50': () => pagina([CRED_ANA]),
      },
      '/credentials',
    );

    expect(await screen.findByRole('row', { name: /Ana Souza CRMV\/SP 12345/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Verificar credencial de Ana Souza' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Nova credencial' })).not.toBeInTheDocument();
  });

  it('sem credential.verify só consulta', async () => {
    renderApp(
      {
        ...sessaoAberta(aMe([])),
        'GET /credentials?limit=50': () => pagina([CRED_ANA]),
      },
      '/credentials',
    );

    await screen.findByText('CRMV/SP 12345');

    expect(screen.queryByRole('button', { name: 'Nova credencial' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Verificar credencial|Suspender credencial/ }),
    ).not.toBeInTheDocument();
  });

  it('cadastra credencial com o profissional escolhido e número sem pontuação', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...usuarios,
        'GET /credentials?limit=50': sequence(pagina([]), pagina([CRED_ANA])),
        'POST /credentials': () => ({ status: 201, body: CRED_ANA }),
      },
      '/credentials',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova credencial' }));
    await user.selectOptions(screen.getByLabelText('Profissional'), 'Ana Souza');
    await user.selectOptions(screen.getByLabelText('UF'), 'SP');
    await user.type(screen.getByLabelText('Número de registro'), '12.345-6');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('row', { name: /Ana Souza CRMV\/SP 12345/ })).toBeVisible();
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/credentials')?.body).toEqual({
      membershipId: MEMBRO_ANA,
      council: 'CRMV',
      uf: 'SP',
      number: '123456',
    });
    expect(screen.queryByLabelText('Número de registro')).not.toBeInTheDocument();
  });

  it('valida o cadastro antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...gerente(), ...usuarios, 'GET /credentials?limit=50': () => pagina([]) },
      '/credentials',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova credencial' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Selecione um profissional.')).toBeVisible();
    expect(screen.getByLabelText('Profissional')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/credentials')).toBe(false);
  });

  it('mostra o erro da API no formulário (número já cadastrado)', async () => {
    const { user } = renderApp(
      {
        ...gerente(),
        ...usuarios,
        'GET /credentials?limit=50': () => pagina([]),
        'POST /credentials': () =>
          problem(409, 'CREDENTIAL_NUMBER_TAKEN', 'Já existe uma credencial com esse número.'),
      },
      '/credentials',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova credencial' }));
    await user.selectOptions(screen.getByLabelText('Profissional'), 'Ana Souza');
    await user.selectOptions(screen.getByLabelText('UF'), 'SP');
    await user.type(screen.getByLabelText('Número de registro'), '12345');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe uma credencial com esse número.',
    );
  });

  it('verifica sem validade e envia validUntil nulo', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...usuarios,
        'GET /credentials?limit=50': sequence(pagina([CRED_ANA]), pagina([CRED_ANA_VERIFICADA])),
        'POST /credentials/c1/verify': () => ({ status: 200, body: CRED_ANA_VERIFICADA }),
      },
      '/credentials',
    );

    await user.click(
      await screen.findByRole('button', { name: 'Verificar credencial de Ana Souza' }),
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar verificação' }));

    expect(
      await screen.findByRole('row', { name: /Ana Souza CRMV\/SP 12345 Sem validade Verificada/ }),
    ).toBeVisible();
    expect(api.calls.find((c) => c.path === '/credentials/c1/verify')?.body).toEqual({
      validUntil: null,
    });
  });

  it('suspender pede motivo; voltar não envia nada', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...usuarios,
        'GET /credentials?limit=50': () => pagina([CRED_ANA]),
      },
      '/credentials',
    );

    await user.click(
      await screen.findByRole('button', { name: 'Suspender credencial de Ana Souza' }),
    );
    expect(screen.getByLabelText('Motivo da suspensão')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));

    expect(screen.queryByLabelText('Motivo da suspensão')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'POST' && c.path.startsWith('/credentials'))).toBe(
      false,
    );
  });

  it('suspende com motivo de pelo menos 15 caracteres', async () => {
    const { user, api } = renderApp(
      {
        ...gerente(),
        ...usuarios,
        'GET /credentials?limit=50': sequence(pagina([CRED_ANA]), pagina([CRED_ANA_SUSPENSA])),
        'POST /credentials/c1/suspend': () => ({ status: 200, body: CRED_ANA_SUSPENSA }),
      },
      '/credentials',
    );

    await user.click(
      await screen.findByRole('button', { name: 'Suspender credencial de Ana Souza' }),
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar suspensão' }));
    expect(await screen.findByText('Use pelo menos 15 caracteres.')).toBeVisible();
    expect(api.calls.some((c) => c.path === '/credentials/c1/suspend')).toBe(false);

    await user.type(screen.getByLabelText('Motivo da suspensão'), 'Documento vencido');
    await user.click(screen.getByRole('button', { name: 'Confirmar suspensão' }));

    expect(
      await screen.findByRole('row', { name: /Ana Souza CRMV\/SP 12345 Sem validade Suspensa/ }),
    ).toBeVisible();
    expect(api.calls.find((c) => c.path === '/credentials/c1/suspend')?.body).toEqual({
      reason: 'Documento vencido',
    });
  });

  it('não oferece verificar nem suspender a própria credencial', async () => {
    renderApp(
      {
        ...gerente(),
        ...usuarios,
        'GET /credentials?limit=50': () => pagina([CRED_BIA]),
      },
      '/credentials',
    );

    await screen.findByRole('row', { name: /Bia Lima/ });

    expect(
      screen.queryByRole('button', { name: 'Verificar credencial de Bia Lima' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Suspender credencial de Bia Lima' }),
    ).not.toBeInTheDocument();
  });

  it('erro ao carregar a lista aparece como alerta', async () => {
    renderApp(
      {
        ...sessaoAberta(aMe(['credential.verify'])),
        'GET /credentials?limit=50': () => ({ status: 500 }),
      },
      '/credentials',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo.');
  });

  it('a tela com o formulário aberto é acessível', async () => {
    const { user, container } = renderApp(
      { ...gerente(), ...usuarios, 'GET /credentials?limit=50': () => pagina([CRED_ANA]) },
      '/credentials',
    );

    await user.click(await screen.findByRole('button', { name: 'Nova credencial' }));

    await expectAccessible(container);
  });
});
