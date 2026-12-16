import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Clock } from '../time/clock.js';
import { loadSigningKey, type SigningKey } from './signing-key.js';

/** Validade do access token (PLANEJAMENTO §5.2). */
const VALIDADE_MS = 15 * 60_000;
const ALG = 'EdDSA';
/** Tipo do JWT (RFC 9068): impede que outro token da API seja aceito como access token. */
const TIPO = 'at+jwt';

/** Usuário do laboratório, pelo vínculo. */
export interface MemberAccess {
  readonly userId: string;
  readonly tenantId: string;
  readonly membershipId: string;
}

/** Suporte da plataforma, pela concessão temporária (RN-IDN-06). */
export interface SupportAccess {
  readonly userId: string;
  readonly tenantId: string;
  readonly supportGrantId: string;
}

export type AccessTokenSubject = MemberAccess | SupportAccess;

export const isSupportAccess = (s: AccessTokenSubject): s is SupportAccess => 'supportGrantId' in s;

export class InvalidAccessTokenError extends Error {
  override readonly name = 'InvalidAccessTokenError';
}

const base = { sub: z.uuid(), tenant_id: z.uuid() };
const claimsSchema = z.union([
  z.strictObject({ ...base, membership_id: z.uuid() }),
  z.strictObject({ ...base, support_grant_id: z.uuid() }),
]);
/** Claims registradas do JWT, fora da validação de domínio. */
const REGISTRADAS = ['iat', 'exp'] as const;

/**
 * Emite e valida o access JWT: sub, tenant_id e exatamente um entre membership_id
 * (PLANEJAMENTO §6.1) e support_grant_id (acesso de suporte, §6.2).
 */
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
    const vinculo = isSupportAccess(subject)
      ? { support_grant_id: subject.supportGrantId }
      : { membership_id: subject.membershipId };
    return await new SignJWT({ tenant_id: subject.tenantId, ...vinculo })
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
      const proprias = Object.fromEntries(
        Object.entries(payload).filter(([k]) => !(REGISTRADAS as readonly string[]).includes(k)),
      );
      const claims = claimsSchema.parse(proprias);
      return 'support_grant_id' in claims
        ? {
            userId: claims.sub,
            tenantId: claims.tenant_id,
            supportGrantId: claims.support_grant_id,
          }
        : { userId: claims.sub, tenantId: claims.tenant_id, membershipId: claims.membership_id };
    } catch {
      throw new InvalidAccessTokenError('access token inválido');
    }
  }
}
