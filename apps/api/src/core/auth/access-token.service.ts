import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Clock } from '../time/clock.js';
import { loadSigningKey, type SigningKey } from './signing-key.js';

/** Validade do access token (PLANEJAMENTO §5.2). */
const VALIDADE_MS = 15 * 60_000;
const ALG = 'EdDSA';
/** Tipo do JWT (RFC 9068): impede que outro token da API seja aceito como access token. */
const TIPO = 'at+jwt';

export interface AccessTokenSubject {
  readonly userId: string;
  readonly tenantId: string;
  readonly membershipId: string;
}

export class InvalidAccessTokenError extends Error {
  override readonly name = 'InvalidAccessTokenError';
}

const claimsSchema = z.object({
  sub: z.uuid(),
  tenant_id: z.uuid(),
  membership_id: z.uuid(),
});

/** Emite e valida o access JWT (sub, tenant_id, membership_id — PLANEJAMENTO §6.1). */
export class AccessTokenService {
  private readonly key: SigningKey;

  constructor(
    privateKeyPem: string,
    private readonly clock: Clock,
  ) {
    this.key = loadSigningKey(privateKeyPem);
  }

  get keyId(): string {
    return this.key.keyId;
  }

  async issue(subject: AccessTokenSubject): Promise<string> {
    const agora = this.clock.now();
    return await new SignJWT({ tenant_id: subject.tenantId, membership_id: subject.membershipId })
      .setProtectedHeader({ alg: ALG, kid: this.key.keyId, typ: TIPO })
      .setSubject(subject.userId)
      .setIssuedAt(agora)
      .setExpirationTime(new Date(agora.getTime() + VALIDADE_MS))
      .sign(this.key.privateKey);
  }

  async verify(token: string): Promise<AccessTokenSubject> {
    try {
      const { payload } = await jwtVerify(token, this.key.publicKey, {
        algorithms: [ALG],
        typ: TIPO,
        currentDate: this.clock.now(),
        requiredClaims: ['exp', 'iat'],
      });
      const claims = claimsSchema.parse(payload);
      return { userId: claims.sub, tenantId: claims.tenant_id, membershipId: claims.membership_id };
    } catch {
      throw new InvalidAccessTokenError('access token inválido');
    }
  }
}
