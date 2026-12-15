import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Clock } from '../time/clock.js';
import { loadSigningKey, type SigningKey } from './signing-key.js';

export const LOGIN_STEPS = ['MFA', 'SELECT_TENANT'] as const;
export type LoginStep = (typeof LOGIN_STEPS)[number];

const VALIDADE_MS = 5 * 60_000;
const ALG = 'EdDSA';
const TIPO = 'step+jwt';

export class InvalidStepTokenError extends Error {
  override readonly name = 'InvalidStepTokenError';
}

const claimsSchema = z.object({ sub: z.uuid(), step: z.enum(LOGIN_STEPS) });

/**
 * Token curto entre as etapas do login (senha → TOTP → escolha do laboratório). Não dá
 * acesso a nenhuma rota: só vale para a etapa indicada e tem tipo próprio (`step+jwt`).
 */
export class StepTokenService {
  private readonly key: SigningKey;

  constructor(
    privateKeyPem: string,
    private readonly clock: Clock,
  ) {
    this.key = loadSigningKey(privateKeyPem);
  }

  async issue(userId: string, step: LoginStep): Promise<string> {
    const agora = this.clock.now();
    return await new SignJWT({ step })
      .setProtectedHeader({ alg: ALG, kid: this.key.keyId, typ: TIPO })
      .setSubject(userId)
      .setIssuedAt(agora)
      .setExpirationTime(new Date(agora.getTime() + VALIDADE_MS))
      .sign(this.key.privateKey);
  }

  /** Devolve o id do usuário se o token é válido para a etapa. */
  async verify(token: string, step: LoginStep): Promise<string> {
    const claims = await jwtVerify(token, this.key.publicKey, {
      algorithms: [ALG],
      typ: TIPO,
      currentDate: this.clock.now(),
      requiredClaims: ['exp', 'iat'],
    })
      .then(({ payload }) => claimsSchema.parse(payload))
      .catch(() => {
        throw new InvalidStepTokenError('token de etapa inválido');
      });
    if (claims.step !== step) {
      throw new InvalidStepTokenError('token de etapa inválido');
    }
    return claims.sub;
  }
}
