import { describe, expect, it } from 'vitest';
import {
  createCredentialRequestSchema,
  credentialListQuerySchema,
  nextCredentialStatus,
  suspendCredentialRequestSchema,
  verifyCredentialRequestSchema,
} from './credential.js';

const ID = '0193b6a0-0000-7000-8000-000000000001';
const credencial = { membershipId: ID, uf: ' sp ', number: ' 12.345-6 ' };

describe('createCredentialRequestSchema', () => {
  it('normaliza UF e número e usa CRMV como conselho padrão', () => {
    expect(createCredentialRequestSchema.parse(credencial)).toEqual({
      membershipId: ID,
      council: 'CRMV',
      uf: 'SP',
      number: '123456',
    });
  });

  it('número com letra (ex.: inscrição secundária) fica em maiúsculas', () => {
    expect(createCredentialRequestSchema.parse({ ...credencial, number: '1234/s' })).toMatchObject({
      number: '1234S',
    });
  });

  it('aceita outro conselho e o título profissional', () => {
    expect(
      createCredentialRequestSchema.parse({
        ...credencial,
        council: ' crbio ',
        title: ' Biólogo ',
      }),
    ).toMatchObject({ council: 'CRBIO', title: 'Biólogo' });
  });

  it.each([
    ['vínculo malformado', { membershipId: 'x' }],
    ['UF inexistente', { uf: 'XX' }],
    ['número vazio', { number: ' - ' }],
    ['número com símbolo', { number: '12#45' }],
    ['número longo demais', { number: '1'.repeat(21) }],
    ['conselho com dígito', { council: 'CRM1' }],
    ['conselho curto', { council: 'C' }],
    ['conselho longo demais', { council: 'C'.repeat(11) }],
    ['título vazio', { title: ' ' }],
    ['título longo demais', { title: 'x'.repeat(101) }],
    ['status, que nasce PENDENTE', { status: 'VERIFICADA' }],
  ])('recusa %s', (_caso, mudanca) => {
    expect(createCredentialRequestSchema.safeParse({ ...credencial, ...mudanca }).success).toBe(
      false,
    );
  });
});

describe('verifyCredentialRequestSchema', () => {
  it.each([[{}], [{ validUntil: '2027-12-31' }], [{ validUntil: null }]])('aceita %o', (corpo) => {
    expect(verifyCredentialRequestSchema.safeParse(corpo).success).toBe(true);
  });

  it.each([[{ validUntil: '31/12/2027' }], [{ validUntil: '2027-02-30' }], [{ status: 'X' }]])(
    'recusa %o',
    (corpo) => {
      expect(verifyCredentialRequestSchema.safeParse(corpo).success).toBe(false);
    },
  );
});

describe('suspendCredentialRequestSchema', () => {
  it('exige motivo de 15 a 1000 caracteres, sem espaços nas pontas', () => {
    const motivo = '  Registro cancelado no CRMV  ';

    expect(suspendCredentialRequestSchema.parse({ reason: motivo })).toEqual({
      reason: 'Registro cancelado no CRMV',
    });
    expect(suspendCredentialRequestSchema.safeParse({ reason: 'x'.repeat(15) }).success).toBe(true);
    expect(suspendCredentialRequestSchema.safeParse({ reason: 'x'.repeat(14) }).success).toBe(
      false,
    );
    expect(suspendCredentialRequestSchema.safeParse({ reason: 'x'.repeat(1001) }).success).toBe(
      false,
    );
    expect(suspendCredentialRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('credentialListQuerySchema', () => {
  it('filtra por vínculo opcionalmente, com a paginação padrão', () => {
    expect(credentialListQuerySchema.parse({})).toEqual({ limit: 50 });
    expect(credentialListQuerySchema.parse({ membershipId: ID })).toEqual({
      membershipId: ID,
      limit: 50,
    });
    expect(credentialListQuerySchema.safeParse({ membershipId: 'x' }).success).toBe(false);
  });
});

describe('[RN-PRM-12] ciclo da credencial profissional', () => {
  it.each([
    ['PENDENTE', 'VERIFY', 'VERIFICADA'],
    ['VERIFICADA', 'VERIFY', 'VERIFICADA'],
    ['SUSPENSA', 'VERIFY', 'VERIFICADA'],
    ['PENDENTE', 'SUSPEND', 'SUSPENSA'],
    ['VERIFICADA', 'SUSPEND', 'SUSPENSA'],
  ] as const)('%s com %s vai para %s', (atual, acao, proximo) => {
    expect(nextCredentialStatus(atual, acao)).toBe(proximo);
  });

  it('suspender uma credencial já suspensa não é transição válida', () => {
    expect(nextCredentialStatus('SUSPENSA', 'SUSPEND')).toBeNull();
  });
});
