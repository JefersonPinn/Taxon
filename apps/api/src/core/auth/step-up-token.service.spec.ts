import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FixedClock } from '../time/clock.js';
import { AccessTokenService } from './access-token.service.js';
import { StepTokenService } from './step-token.service.js';
import { StepUpTokenService } from './step-up-token.service.js';

const CHAVE = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
const SESSAO = {
  userId: '0190a000-0000-7000-8000-000000000001',
  membershipId: '0190a000-0000-7000-8000-000000000003',
};

const montar = () => {
  const clock = new FixedClock(new Date('2026-01-10T12:00:00Z'));
  return { clock, stepUps: new StepUpTokenService(CHAVE, clock) };
};

describe('[RN-IDN-05] StepUpTokenService — reautenticação recente', () => {
  it('vale para o mesmo usuário e vínculo até 5 minutos, e não depois', async () => {
    const { stepUps, clock } = montar();
    const token = await stepUps.issue(SESSAO);

    clock.advance(5 * 60_000 - 1_000);
    const dentro = await stepUps.isValidFor(token, SESSAO);
    clock.advance(2_000);
    const fora = await stepUps.isValidFor(token, SESSAO);

    expect({ dentro, fora }).toEqual({ dentro: true, fora: false });
  });

  it('não vale para outro usuário nem para outro vínculo', async () => {
    const { stepUps } = montar();
    const token = await stepUps.issue(SESSAO);

    const outroUsuario = await stepUps.isValidFor(token, {
      ...SESSAO,
      userId: '0190a000-0000-7000-8000-0000000000ff',
    });
    const outroVinculo = await stepUps.isValidFor(token, {
      ...SESSAO,
      membershipId: '0190a000-0000-7000-8000-0000000000ee',
    });

    expect({ outroUsuario, outroVinculo }).toEqual({ outroUsuario: false, outroVinculo: false });
  });

  it('não aceita access token nem token de etapa do login', async () => {
    const { stepUps, clock } = montar();
    const acesso = await new AccessTokenService(CHAVE, clock).issue({
      ...SESSAO,
      tenantId: '0190a000-0000-7000-8000-000000000002',
    });
    const etapa = await new StepTokenService(CHAVE, clock).issue(SESSAO.userId, 'MFA');

    expect(await stepUps.isValidFor(acesso, SESSAO)).toBe(false);
    expect(await stepUps.isValidFor(etapa, SESSAO)).toBe(false);
  });

  it('recusa texto que não é JWT', async () => {
    expect(await montar().stepUps.isValidFor('x', SESSAO)).toBe(false);
  });
});
