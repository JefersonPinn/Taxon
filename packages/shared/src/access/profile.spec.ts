import { describe, expect, it } from 'vitest';
import {
  assignProfileRequestSchema,
  createProfileRequestSchema,
  replaceProfilePermissionsRequestSchema,
  updateProfileRequestSchema,
} from './profile.js';

const ID = '0193b6a0-0000-7000-8000-000000000001';

describe('createProfileRequestSchema', () => {
  it('aceita nome, audiência e permissões do catálogo', () => {
    expect(
      createProfileRequestSchema.parse({
        name: ' Recepção ',
        audience: 'LAB',
        permissions: ['order.read', 'sample.receive'],
      }),
    ).toEqual({ name: 'Recepção', audience: 'LAB', permissions: ['order.read', 'sample.receive'] });
  });

  it.each([
    ['nome vazio', { name: ' ' }],
    ['nome longo demais', { name: 'x'.repeat(101) }],
    ['audiência desconhecida', { audience: 'ADMIN' }],
    ['sem permissões', { permissions: [] }],
    ['permissão fora do catálogo', { permissions: ['order.delete'] }],
    ['permissão repetida', { permissions: ['order.read', 'order.read'] }],
    ['campo desconhecido', { templateKey: 'GERENTE' }],
  ])('recusa %s', (_caso, mudanca) => {
    expect(
      createProfileRequestSchema.safeParse({
        name: 'Recepção',
        audience: 'LAB',
        permissions: ['order.read'],
        ...mudanca,
      }).success,
    ).toBe(false);
  });
});

describe('updateProfileRequestSchema', () => {
  it('aceita renomear ou desativar', () => {
    expect(updateProfileRequestSchema.parse({ isActive: false })).toEqual({ isActive: false });
  });

  it.each([
    ['corpo vazio', {}],
    ['audiência, que é imutável', { audience: 'CLINIC' }],
    ['permissões, que têm rota própria', { permissions: ['order.read'] }],
  ])('recusa %s', (_caso, corpo) => {
    expect(updateProfileRequestSchema.safeParse(corpo).success).toBe(false);
  });
});

describe('replaceProfilePermissionsRequestSchema', () => {
  it('aceita a lista inteira', () => {
    expect(replaceProfilePermissionsRequestSchema.parse({ permissions: ['order.read'] })).toEqual({
      permissions: ['order.read'],
    });
  });

  it('recusa lista vazia: para tirar o perfil de uso, desative-o', () => {
    expect(replaceProfilePermissionsRequestSchema.safeParse({ permissions: [] }).success).toBe(
      false,
    );
  });
});

describe('assignProfileRequestSchema', () => {
  it.each([
    [{ profileId: ID, scopeType: 'TENANT' }],
    [{ profileId: ID, scopeType: 'LAB_UNIT', labUnitId: ID }],
    [{ profileId: ID, scopeType: 'CLINIC', clinicId: ID }],
    [{ profileId: ID, scopeType: 'CLINIC_BRANCH', clinicBranchId: ID }],
  ])('aceita %o', (corpo) => {
    expect(assignProfileRequestSchema.parse(corpo)).toEqual(corpo);
  });

  it.each([
    ['unidade sem o id', { profileId: ID, scopeType: 'LAB_UNIT' }],
    ['tenant com unidade', { profileId: ID, scopeType: 'TENANT', labUnitId: ID }],
    ['clínica com o id de filial', { profileId: ID, scopeType: 'CLINIC', clinicBranchId: ID }],
    ['escopo desconhecido', { profileId: ID, scopeType: 'GLOBAL' }],
    ['perfil que não é uuid', { profileId: 'x', scopeType: 'TENANT' }],
  ])('recusa %s', (_caso, corpo) => {
    expect(assignProfileRequestSchema.safeParse(corpo).success).toBe(false);
  });
});
