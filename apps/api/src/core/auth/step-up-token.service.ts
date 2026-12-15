import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Clock } from '../time/clock.js';
import { loadSigningKey, type SigningKey } from './signing-key.js';

/** Janela da reautenticação no ato (PLANEJAMENTO §6.2). */
const VALIDADE_MS = 5 * 60_000;
const ALG = 'EdDSA';
const TIPO = 'stepup+jwt';

export interface StepUpSubject {
  readonly userId: string;
  readonly membershipId: string;
}

const claimsSchema = z.object({ sub: z.uuid(), membership_id: z.uuid() });

/**
 * Prova de reautenticação recente (TOTP), exigida pelas permissões com `requiresStepUp`.
 * Amarrada ao usuário e ao vínculo; tipo próprio, então não serve como access token.
 */
export class StepUpTokenService {
  private readonly key: SigningKey;

  constructor(
    privateKeyPem: string,
    private readonly clock: Clock,
  ) {
    this.key = loadSigningKey(privateKeyPem);
  }

  async issue(subject: StepUpSubject): Promise<string> {
    const agora = this.clock.now();
    return await new SignJWT({ membership_id: subject.membershipId })
      .setProtectedHeader({ alg: ALG, kid: this.key.keyId, typ: TIPO })
      .setSubject(subject.userId)
      .setIssuedAt(agora)
      .setExpirationTime(new Date(agora.getTime() + VALIDADE_MS))
      .sign(this.key.privateKey);
  }

  async isValidFor(token: string, subject: StepUpSubject): Promise<boolean> {
    return await jwtVerify(token, this.key.publicKey, {
      algorithms: [ALG],
      typ: TIPO,
      subject: subject.userId,
      currentDate: this.clock.now(),
      requiredClaims: ['exp', 'iat'],
    })
      .then(({ payload }) => claimsSchema.parse(payload).membership_id === subject.membershipId)
      .catch(() => false);
  }
}
