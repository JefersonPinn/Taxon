import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectAccessible, problem, sequence } from '../../test/fake-api';
import { aMe, renderApp, sessaoAberta } from '../../test/render-app';

const id = (n: number) => `0193b6a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const BIA = {
  membershipId: id(1),
  userId: id(2),
  name: 'Bia Lima',
  email: 'bia@lab.com',
  memberType: 'LAB',
  status: 'ATIVO',
};
const CARLOS = {
  ...BIA,
  membershipId: id(3),
  userId: id(4),
  name: 'Carlos Souza',
  memberType: 'CLINIC',
};

const perfil = (n: number, name: string, audience: string, isActive = true) => ({
  id: id(n),
  name,
  audience,
  templateKey: null,
  isActive,
  permissions: [],
});
const PERFIS = [
  perfil(10, 'Gerente', 'LAB'),
  perfil(11, 'Analista', 'LAB'),
  perfil(12, 'Antigo', 'LAB', false),
  perfil(13, 'Veterinário', 'CLINIC'),
];
const CENTRO = { id: id(20), code: 'CEN', name: 'Centro', isActive: true };
const CLINICA = {
  id: id(30),
  tradeName: 'Clínica Norte',
  legalName: 'Clínica Norte Ltda',
  isActive: true,
};
const FILIAL = { id: id(31), clinicId: id(30), name: 'Filial Sul', isActive: true };

const atribuicao = (n: number, profileName: string, scope: Record<string, string>) => ({
  id: id(n),
  profileId: id(10),
  profileName,
  labUnitId: null,
  clinicId: null,
  clinicBranchId: null,
  ...scope,
});

const pagina = (items: unknown[]) => ({ status: 200, body: { items, nextCursor: null } });

const rotas = {
  ...sessaoAberta(aMe(['user.manage', 'profile.manage', 'lab_unit.manage', 'clinic.manage'])),
  'GET /users?limit=50': () => pagina([BIA, CARLOS]),
  'GET /profiles?limit=50': () => pagina(PERFIS),
  'GET /lab-units?limit=50': () => pagina([CENTRO]),
  'GET /clinics?limit=50': () => pagina([CLINICA]),
  [`GET /clinics/${id(30)}/branches?limit=50`]: () => pagina([FILIAL]),
};

const abrir = async (user: { click: (e: Element) => Promise<void> }, nome: string) => {
  await user.click(await screen.findByRole('button', { name: `Perfis de ${nome}` }));
  return screen.findByRole('region', { name: `Perfis de ${nome}` });
};

describe('perfis atribuídos ao usuário (escopo por PLANEJAMENTO §6.2)', () => {
  it('lista os perfis do vínculo com o escopo por nome', async () => {
    const { user } = renderApp(
      {
        ...rotas,
        [`GET /memberships/${id(1)}/profiles`]: () => ({
          status: 200,
          body: [
            atribuicao(40, 'Gerente', { scopeType: 'TENANT' }),
            atribuicao(41, 'Analista', { scopeType: 'LAB_UNIT', labUnitId: id(20) }),
          ],
        }),
      },
      '/users',
    );

    const secao = await abrir(user, 'Bia Lima');

    expect(await within(secao).findByText('Gerente — Todo o laboratório')).toBeVisible();
    expect(await within(secao).findByText('Analista — Unidade Centro')).toBeVisible();
  });

  it('atribui perfil de laboratório numa unidade: só perfis ativos do mesmo público', async () => {
    const { user, api } = renderApp(
      {
        ...rotas,
        [`GET /memberships/${id(1)}/profiles`]: sequence(
          { status: 200, body: [] },
          {
            status: 200,
            body: [atribuicao(41, 'Analista', { scopeType: 'LAB_UNIT', labUnitId: id(20) })],
          },
        ),
        [`POST /memberships/${id(1)}/profiles`]: () => ({
          status: 201,
          body: atribuicao(41, 'Analista', { scopeType: 'LAB_UNIT', labUnitId: id(20) }),
        }),
      },
      '/users',
    );

    const secao = await abrir(user, 'Bia Lima');
    const perfis = await within(secao).findByLabelText('Perfil');
    expect(within(perfis).queryByRole('option', { name: 'Antigo' })).not.toBeInTheDocument();
    expect(within(perfis).queryByRole('option', { name: 'Veterinário' })).not.toBeInTheDocument();
    await user.selectOptions(perfis, 'Analista');
    const escopo = within(secao).getByLabelText('Escopo');
    expect(within(escopo).queryByRole('option', { name: 'Filial' })).not.toBeInTheDocument();
    await user.selectOptions(escopo, 'Unidade');
    await user.selectOptions(await within(secao).findByLabelText('Unidade'), 'Centro');
    await user.click(within(secao).getByRole('button', { name: 'Atribuir perfil' }));

    expect(await within(secao).findByText('Analista — Unidade Centro')).toBeVisible();
    expect(
      api.calls.find((c) => c.method === 'POST' && c.path.startsWith('/memberships'))?.body,
    ).toEqual({
      profileId: id(11),
      scopeType: 'LAB_UNIT',
      labUnitId: id(20),
    });
  });

  it('vínculo de clínica recebe perfil de clínica numa filial escolhida pela clínica', async () => {
    const { user, api } = renderApp(
      {
        ...rotas,
        [`GET /memberships/${id(3)}/profiles`]: () => ({ status: 200, body: [] }),
        [`POST /memberships/${id(3)}/profiles`]: () => ({
          status: 201,
          body: atribuicao(42, 'Veterinário', {
            scopeType: 'CLINIC_BRANCH',
            clinicBranchId: id(31),
          }),
        }),
      },
      '/users',
    );

    const secao = await abrir(user, 'Carlos Souza');
    await user.selectOptions(await within(secao).findByLabelText('Perfil'), 'Veterinário');
    const escopo = within(secao).getByLabelText('Escopo');
    expect(
      within(escopo).queryByRole('option', { name: 'Todo o laboratório' }),
    ).not.toBeInTheDocument();
    await user.selectOptions(escopo, 'Filial');
    await user.selectOptions(await within(secao).findByLabelText('Clínica'), 'Clínica Norte');
    await user.selectOptions(await within(secao).findByLabelText('Filial'), 'Filial Sul');
    await user.click(within(secao).getByRole('button', { name: 'Atribuir perfil' }));

    await screen.findAllByText(/Veterinário/);
    expect(
      api.calls.find((c) => c.method === 'POST' && c.path.startsWith('/memberships'))?.body,
    ).toEqual({
      profileId: id(13),
      scopeType: 'CLINIC_BRANCH',
      clinicBranchId: id(31),
    });
  });

  it('exige o alvo do escopo antes de enviar', async () => {
    const { user, api } = renderApp(
      { ...rotas, [`GET /memberships/${id(1)}/profiles`]: () => ({ status: 200, body: [] }) },
      '/users',
    );

    const secao = await abrir(user, 'Bia Lima');
    await user.selectOptions(await within(secao).findByLabelText('Perfil'), 'Analista');
    await user.selectOptions(within(secao).getByLabelText('Escopo'), 'Unidade');
    await user.click(within(secao).getByRole('button', { name: 'Atribuir perfil' }));

    expect(await within(secao).findByLabelText('Unidade')).toHaveAttribute('aria-invalid', 'true');
    expect(api.calls.some((c) => c.method === 'POST' && c.path.startsWith('/memberships'))).toBe(
      false,
    );
  });

  it('remove a atribuição só depois de confirmar', async () => {
    const { user, api } = renderApp(
      {
        ...rotas,
        [`GET /memberships/${id(1)}/profiles`]: sequence(
          { status: 200, body: [atribuicao(40, 'Gerente', { scopeType: 'TENANT' })] },
          { status: 200, body: [] },
        ),
        [`DELETE /memberships/${id(1)}/profiles/${id(40)}`]: () => ({ status: 204 }),
      },
      '/users',
    );

    const secao = await abrir(user, 'Bia Lima');
    await user.click(
      await within(secao).findByRole('button', { name: 'Remover Gerente — Todo o laboratório' }),
    );
    await user.click(within(secao).getByRole('button', { name: 'Voltar' }));
    expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false);

    await user.click(
      within(secao).getByRole('button', { name: 'Remover Gerente — Todo o laboratório' }),
    );
    await user.click(within(secao).getByRole('button', { name: 'Confirmar remoção' }));

    expect(await within(secao).findByText('Nenhum perfil atribuído.')).toBeVisible();
    expect(api.calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  it('mostra o erro da API', async () => {
    const { user } = renderApp(
      {
        ...rotas,
        [`GET /memberships/${id(1)}/profiles`]: () => ({ status: 200, body: [] }),
        [`POST /memberships/${id(1)}/profiles`]: () =>
          problem(422, 'PROFILE_UNGRANTABLE', 'Você não pode conceder esse perfil.'),
      },
      '/users',
    );

    const secao = await abrir(user, 'Bia Lima');
    await user.selectOptions(await within(secao).findByLabelText('Perfil'), 'Gerente');
    await user.click(within(secao).getByRole('button', { name: 'Atribuir perfil' }));

    expect(await within(secao).findByRole('alert')).toHaveTextContent(
      'Você não pode conceder esse perfil.',
    );
  });

  it('a seção aberta é acessível', async () => {
    const { user, container } = renderApp(
      {
        ...rotas,
        [`GET /memberships/${id(1)}/profiles`]: () => ({
          status: 200,
          body: [atribuicao(40, 'Gerente', { scopeType: 'TENANT' })],
        }),
      },
      '/users',
    );

    const secao = await abrir(user, 'Bia Lima');
    await within(secao).findByText('Gerente — Todo o laboratório');

    await expectAccessible(container);
  });
});
