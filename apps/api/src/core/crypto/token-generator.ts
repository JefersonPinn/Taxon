import { createHash, randomBytes } from 'node:crypto';

/** Porta de tokens opacos (CLAUDE.md §4.3): sem dado pessoal, sem sequência. */
export interface TokenGenerator {
  /** 256 bits aleatórios em base64url (43 caracteres). */
  opaque(): string;
  /** 128 bits aleatórios em base32 maiúsculo (26 caracteres): cabe num QR pequeno de etiqueta. */
  opaqueBase32(): string;
}

export const TOKEN_GENERATOR = Symbol('TokenGenerator');

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Base32 da RFC 4648, sem `=` de preenchimento. */
export function base32(bytes: Uint8Array): string {
  let saida = '';
  let acumulado = 0;
  let bits = 0;
  for (const byte of bytes) {
    acumulado = (acumulado << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      saida += ALFABETO.charAt((acumulado >>> bits) & 31);
    }
  }
  if (bits > 0) {
    saida += ALFABETO.charAt((acumulado << (5 - bits)) & 31);
  }
  return saida;
}

export class RandomTokenGenerator implements TokenGenerator {
  opaque(): string {
    return randomBytes(32).toString('base64url');
  }

  opaqueBase32(): string {
    return base32(randomBytes(16));
  }
}

/** Hash para guardar tokens opacos sem poder reconstruí-los (ex.: refresh em user_sessions). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
