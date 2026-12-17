import { describe, expect, it } from 'vitest';
import {
  acceptInvitationAsMemberRequestSchema,
  acceptInvitationRequestSchema,
  createInvitationRequestSchema,
  newPasswordSchema,
  updateMembershipRequestSchema,
} from './invitation.js';

const ID = '0193b6a0-0000-7000-8000-000000000001';
const convite = {
  email: ' Fulana@Lab.com ',
  memberType: 'LAB',
  profiles: [{ profileId: ID, scopeType: 'TENANT' }],
};

describe('createInvitationRequestSchema', () => {
  it('normaliza o e-mail e aceita perfis com escopo', () => {
    expect(createInvitationRequestSchema.parse(convite)).toEqual({
      email: 'fulana@lab.com',
      memberType: 'LAB',
      profiles: [{ profileId: ID, scopeType: 'TENANT' }],
    });
  });

  it('aceita o mesmo perfil em escopos diferentes', () => {
    const outro = '0193b6a0-0000-7000-8000-000000000002';
    const profiles = [
      { profileId: ID, scopeType: 'LAB_UNIT', labUnitId: ID },
      { profileId: ID, scopeType: 'LAB_UNIT', labUnitId: outro },
    ];

    expect(createInvitationRequestSchema.safeParse({ ...convite, profiles }).success).toBe(true);
  });

  it.each([
    ['e-mail inválido', { email: 'fulana' }],
    ['tipo de vínculo desconhecido', { memberType: 'ADMIN' }],
    ['sem perfis', { profiles: [] }],
    ['perfil com escopo incompleto', { profiles: [{ profileId: ID, scopeType: 'LAB_UNIT' }] }],
    [
      'mais de 20 perfis',
      { profiles: Array.from({ length: 21 }, () => ({ profileId: ID, scopeType: 'TENANT' })) },
    ],
    ['nome, que o convidado informa no aceite', { name: 'Fulana' }],
    [
      'o mesmo perfil repetido no mesmo escopo',
      {
        profiles: [
          { profileId: ID, scopeType: 'TENANT' },
          { profileId: ID, scopeType: 'TENANT' },
        ],
      },
    ],
  ])('recusa %s', (_caso, mudanca) => {
    expect(createInvitationRequestSchema.safeParse({ ...convite, ...mudanca }).success).toBe(false);
  });
});

describe('createInvitationRequestSchema: perfis repetidos', () => {
  it('explica ao usuário que o perfil se repete no mesmo escopo', () => {
    const repetido = { profileId: ID, scopeType: 'TENANT' };
    const resultado = createInvitationRequestSchema.safeParse({
      ...convite,
      profiles: [repetido, repetido],
    });

    expect(resultado.error?.issues.map((i) => i.message)).toEqual([
      'O mesmo perfil aparece repetido no mesmo escopo.',
    ]);
  });
});

describe('acceptInvitationAsMemberRequestSchema', () => {
  it('aceita só o token', () => {
    expect(acceptInvitationAsMemberRequestSchema.parse({ token: 'abc' })).toEqual({
      token: 'abc',
    });
  });

  it.each([
    ['sem token', {}],
    ['token vazio', { token: '' }],
    ['nome ou senha, que a conta já tem', { token: 'abc', password: 'cavalo bateria grampo' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(acceptInvitationAsMemberRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('newPasswordSchema', () => {
  it('aceita senha com 15 caracteres ou mais, sem exigir composição', () => {
    expect(newPasswordSchema.safeParse('cavalo bateria grampo').success).toBe(true);
    expect(newPasswordSchema.safeParse('x'.repeat(15)).success).toBe(true);
  });

  it.each([
    ['curta demais', 'x'.repeat(14)],
    ['longa demais', 'x'.repeat(129)],
  ])('recusa senha %s', (_caso, senha) => {
    expect(newPasswordSchema.safeParse(senha).success).toBe(false);
  });
});

describe('acceptInvitationRequestSchema', () => {
  it('aceita token, nome e senha', () => {
    expect(
      acceptInvitationRequestSchema.parse({
        token: 'abc',
        name: ' Fulana de Tal ',
        password: 'cavalo bateria grampo',
      }),
    ).toEqual({ token: 'abc', name: 'Fulana de Tal', password: 'cavalo bateria grampo' });
  });

  it.each([
    ['sem token', { token: '' }],
    ['token longo demais', { token: 'x'.repeat(201) }],
    ['nome vazio', { name: ' ' }],
    ['nome longo demais', { name: 'x'.repeat(201) }],
    ['senha curta', { password: 'curta' }],
  ])('recusa %s', (_caso, mudanca) => {
    expect(
      acceptInvitationRequestSchema.safeParse({
        token: 'abc',
        name: 'Fulana',
        password: 'cavalo bateria grampo',
        ...mudanca,
      }).success,
    ).toBe(false);
  });
});

describe('updateMembershipRequestSchema', () => {
  it.each([['ATIVO'], ['INATIVO']])('aceita status %s', (status) => {
    expect(updateMembershipRequestSchema.parse({ status })).toEqual({ status });
  });

  it.each([
    ['status desconhecido', { status: 'BLOQUEADO' }],
    ['corpo vazio', {}],
    ['tipo do vínculo', { status: 'ATIVO', memberType: 'CLINIC' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateMembershipRequestSchema.safeParse(corpo).success).toBe(false);
  });
});
