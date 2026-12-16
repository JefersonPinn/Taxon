import { generateKeyPairSync } from 'node:crypto';
import { SignJWT, decodeProtectedHeader, importPKCS8 } from 'jose';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../time/clock.js';
import { AccessTokenService, InvalidAccessTokenError } from './access-token.service.js';

const chave = () =>
  generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });

const CHAVE = chave();
const INICIO = new Date('2026-01-10T12:00:00Z');
const SUJEITO = {
  userId: '0190a000-0000-7000-8000-000000000001',
  tenantId: '0190a000-0000-7000-8000-000000000002',
  membershipId: '0190a000-0000-7000-8000-000000000003',
};

const montar = (clock = new FixedClock(INICIO), pem = CHAVE) => ({
  clock,
  tokens: new AccessTokenService(pem, clock),
});

describe('AccessTokenService (PLANEJAMENTO §5.2 e §6.1)', () => {
  it('emite token com sub, tenant_id e membership_id e o valida de volta', async () => {
    const { tokens } = montar();

    const token = await tokens.issue(SUJEITO);

    await expect(tokens.verify(token)).resolves.toEqual(SUJEITO);
  });

  it('assina com EdDSA e informa o kid da chave', async () => {
    const { tokens } = montar();

    const header = decodeProtectedHeader(await tokens.issue(SUJEITO));

    expect(header).toMatchObject({ alg: 'EdDSA', kid: tokens.keyId });
    expect(tokens.keyId).toMatch(/^[\w-]{43}$/);
  });

  it('aceita o token até 15 minutos após a emissão', async () => {
    const { tokens, clock } = montar();
    const token = await tokens.issue(SUJEITO);

    clock.advance(15 * 60_000 - 1_000);

    await expect(tokens.verify(token)).resolves.toEqual(SUJEITO);
  });

  it('recusa token expirado (mais de 15 minutos)', async () => {
    const { tokens, clock } = montar();
    const token = await tokens.issue(SUJEITO);

    clock.advance(15 * 60_000 + 1_000);

    await expect(tokens.verify(token)).rejects.toBeInstanceOf(InvalidAccessTokenError);
  });

  it('recusa token assinado por outra chave', async () => {
    const outro = montar(new FixedClock(INICIO), chave()).tokens;

    await expect(montar().tokens.verify(await outro.issue(SUJEITO))).rejects.toBeInstanceOf(
      InvalidAccessTokenError,
    );
  });

  it('recusa token adulterado', async () => {
    const { tokens } = montar();
    const [h, , s] = (await tokens.issue(SUJEITO)).split('.');
    const corpo = Buffer.from(JSON.stringify({ ...SUJEITO, sub: 'outro' })).toString('base64url');

    await expect(tokens.verify(`${h}.${corpo}.${s}`)).rejects.toBeInstanceOf(
      InvalidAccessTokenError,
    );
  });

  it('recusa token com algoritmo diferente de EdDSA (ex.: HS256)', async () => {
    const { tokens } = montar();
    const hs = await new SignJWT({
      tenant_id: SUJEITO.tenantId,
      membership_id: SUJEITO.membershipId,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(SUJEITO.userId)
      .setIssuedAt(INICIO)
      .setExpirationTime(new Date(INICIO.getTime() + 60_000))
      .sign(new TextEncoder().encode('x'.repeat(32)));

    await expect(tokens.verify(hs)).rejects.toBeInstanceOf(InvalidAccessTokenError);
  });

  it('recusa token sem tenant_id ou membership_id', async () => {
    const { tokens } = montar();
    const incompleto = await new SignJWT({})
      .setProtectedHeader({ alg: 'EdDSA', kid: tokens.keyId })
      .setSubject(SUJEITO.userId)
      .setIssuedAt(INICIO)
      .setExpirationTime(new Date(INICIO.getTime() + 60_000))
      .sign(await importPKCS8(CHAVE, 'EdDSA'));

    await expect(tokens.verify(incompleto)).rejects.toBeInstanceOf(InvalidAccessTokenError);
  });

  it('recusa token de outro tipo assinado com a mesma chave (ex.: token de etapa do login)', async () => {
    const { tokens } = montar();
    const deEtapa = await new SignJWT({
      tenant_id: SUJEITO.tenantId,
      membership_id: SUJEITO.membershipId,
    })
      .setProtectedHeader({ alg: 'EdDSA', kid: tokens.keyId, typ: 'step+jwt' })
      .setSubject(SUJEITO.userId)
      .setIssuedAt(INICIO)
      .setExpirationTime(new Date(INICIO.getTime() + 60_000))
      .sign(await importPKCS8(CHAVE, 'EdDSA'));

    await expect(tokens.verify(deEtapa)).rejects.toBeInstanceOf(InvalidAccessTokenError);
  });

  describe('[RN-IDN-06] acesso de suporte', () => {
    const SUPORTE = {
      userId: SUJEITO.userId,
      tenantId: SUJEITO.tenantId,
      supportGrantId: '0190a000-0000-7000-8000-000000000009',
    };

    const assinarCom = async (claims: Record<string, string>) => {
      const { tokens } = montar();
      const token = await new SignJWT({ tenant_id: SUJEITO.tenantId, ...claims })
        .setProtectedHeader({ alg: 'EdDSA', kid: tokens.keyId, typ: 'at+jwt' })
        .setSubject(SUJEITO.userId)
        .setIssuedAt(INICIO)
        .setExpirationTime(new Date(INICIO.getTime() + 60_000))
        .sign(await importPKCS8(CHAVE, 'EdDSA'));
      return { tokens, token };
    };

    it('emite token com a concessão no lugar do vínculo e o valida de volta', async () => {
      const { tokens } = montar();

      const token = await tokens.issue(SUPORTE);

      await expect(tokens.verify(token)).resolves.toEqual(SUPORTE);
    });

    it('recusa token com vínculo e concessão ao mesmo tempo', async () => {
      const { tokens, token } = await assinarCom({
        membership_id: SUJEITO.membershipId,
        support_grant_id: SUPORTE.supportGrantId,
      });

      await expect(tokens.verify(token)).rejects.toBeInstanceOf(InvalidAccessTokenError);
    });

    it('recusa concessão que não é uuid', async () => {
      const { tokens, token } = await assinarCom({ support_grant_id: 'x' });

      await expect(tokens.verify(token)).rejects.toBeInstanceOf(InvalidAccessTokenError);
    });
  });

  it('recusa texto que não é JWT', async () => {
    await expect(montar().tokens.verify('nao-e-jwt')).rejects.toBeInstanceOf(
      InvalidAccessTokenError,
    );
  });
});
