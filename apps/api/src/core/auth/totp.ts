import { Secret, TOTP } from 'otpauth';

const EMISSOR = 'Taxon';
const CODIGO = /^\d{6}$/;
/** Tolerância de relógio: aceita o passo anterior e o seguinte (±30 s). */
const JANELA = 1;

export interface TotpEnrollment {
  /** Segredo em base32 — cifrar antes de gravar (SecretCipher). */
  readonly secret: string;
  /** URI `otpauth://` para o QR do app autenticador. */
  readonly uri: string;
}

function totp(secret: Secret, label = ''): TOTP {
  return new TOTP({ issuer: EMISSOR, label, algorithm: 'SHA1', digits: 6, period: 30, secret });
}

/** TOTP de 6 dígitos e passo de 30 s (RFC 6238), compatível com os apps autenticadores. */
export class Totp {
  generate(label: string): TotpEnrollment {
    const secret = new Secret({ size: 20 });
    return { secret: secret.base32, uri: totp(secret, label).toString() };
  }

  codeAt(secret: string, at: Date): string {
    return totp(Secret.fromBase32(secret)).generate({ timestamp: at.getTime() });
  }

  verify(secret: string, code: string, at: Date): boolean {
    if (!CODIGO.test(code)) {
      return false;
    }
    const delta = totp(Secret.fromBase32(secret)).validate({
      token: code,
      timestamp: at.getTime(),
      window: JANELA,
    });
    return delta !== null;
  }
}
