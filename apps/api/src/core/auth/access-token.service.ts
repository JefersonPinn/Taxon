import { createHash, createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Clock } from '../time/clock.js';

/** Validade do access token (PLANEJAMENTO §5.2). */
const VALIDADE_MS = 15 * 60_000;
const ALG = 'EdDSA';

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

/** kid = thumbprint RFC 7638 da chave pública, para permitir rotação sem configuração extra. */
function thumbprint(publicKey: KeyObject): string {
  const { crv, x } = publicKey.export({ format: 'jwk' });
  return createHash('sha256')
    .update(JSON.stringify({ crv, kty: 'OKP', x }))
    .digest('base64url');
}

/** Emite e valida o access JWT (sub, tenant_id, membership_id — PLANEJAMENTO §6.1). */
export class AccessTokenService {
  readonly keyId: string;
  private readonly privateKey: KeyObject;
  private readonly publicKey: KeyObject;

  constructor(
    privateKeyPem: string,
    private readonly clock: Clock,
  ) {
    this.privateKey = createPrivateKey(privateKeyPem);
    this.publicKey = createPublicKey(this.privateKey);
    this.keyId = thumbprint(this.publicKey);
  }

  async issue(subject: AccessTokenSubject): Promise<string> {
    const agora = this.clock.now();
    return await new SignJWT({ tenant_id: subject.tenantId, membership_id: subject.membershipId })
      .setProtectedHeader({ alg: ALG, kid: this.keyId, typ: 'at+jwt' })
      .setSubject(subject.userId)
      .setIssuedAt(agora)
      .setExpirationTime(new Date(agora.getTime() + VALIDADE_MS))
      .sign(this.privateKey);
  }

  async verify(token: string): Promise<AccessTokenSubject> {
    try {
      const { payload } = await jwtVerify(token, this.publicKey, {
        algorithms: [ALG],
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
