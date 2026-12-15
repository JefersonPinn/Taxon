import { createHash, randomBytes } from 'node:crypto';

/** Porta de tokens opacos (CLAUDE.md §4.3): sem dado pessoal, sem sequência. */
export interface TokenGenerator {
  /** 256 bits aleatórios em base64url (43 caracteres). */
  opaque(): string;
}

export const TOKEN_GENERATOR = Symbol('TokenGenerator');

export class RandomTokenGenerator implements TokenGenerator {
  opaque(): string {
    return randomBytes(32).toString('base64url');
  }
}

/** Hash para guardar tokens opacos sem poder reconstruí-los (ex.: refresh em user_sessions). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
