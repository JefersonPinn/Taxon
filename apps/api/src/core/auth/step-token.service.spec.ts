import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../time/clock.js';
import { AccessTokenService, InvalidAccessTokenError } from './access-token.service.js';
import { InvalidStepTokenError, StepTokenService } from './step-token.service.js';

const CHAVE = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
const INICIO = new Date('2026-01-10T12:00:00Z');
const USUARIO = '0190a000-0000-7000-8000-000000000001';

const montar = () => {
  const clock = new FixedClock(INICIO);
  return { clock, etapas: new StepTokenService(CHAVE, clock) };
};

describe('StepTokenService — tokens curtos entre as etapas do login', () => {
  it('emite e valida token da etapa MFA', async () => {
    const { etapas } = montar();

    const token = await etapas.issue(USUARIO, 'MFA');

    await expect(etapas.verify(token, 'MFA')).resolves.toBe(USUARIO);
  });

  it('recusa token de uma etapa usado em outra', async () => {
    const { etapas } = montar();

    const token = await etapas.issue(USUARIO, 'MFA');

    await expect(etapas.verify(token, 'SELECT_TENANT')).rejects.toBeInstanceOf(
      InvalidStepTokenError,
    );
  });

  it('aceita até 5 minutos e recusa depois', async () => {
    const { etapas, clock } = montar();
    const token = await etapas.issue(USUARIO, 'SELECT_TENANT');

    clock.advance(5 * 60_000 - 1_000);
    await expect(etapas.verify(token, 'SELECT_TENANT')).resolves.toBe(USUARIO);

    clock.advance(2_000);
    await expect(etapas.verify(token, 'SELECT_TENANT')).rejects.toBeInstanceOf(
      InvalidStepTokenError,
    );
  });

  it('não aceita access token como token de etapa, nem o contrário', async () => {
    const { etapas, clock } = montar();
    const acesso = new AccessTokenService(CHAVE, clock);
    const tokenDeAcesso = await acesso.issue({
      userId: USUARIO,
      tenantId: '0190a000-0000-7000-8000-000000000002',
      membershipId: '0190a000-0000-7000-8000-000000000003',
    });

    await expect(etapas.verify(tokenDeAcesso, 'MFA')).rejects.toBeInstanceOf(InvalidStepTokenError);
    await expect(acesso.verify(await etapas.issue(USUARIO, 'MFA'))).rejects.toBeInstanceOf(
      InvalidAccessTokenError,
    );
  });

  it('recusa texto que não é JWT', async () => {
    await expect(montar().etapas.verify('x', 'MFA')).rejects.toBeInstanceOf(InvalidStepTokenError);
  });
});
