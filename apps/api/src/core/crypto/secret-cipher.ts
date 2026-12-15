import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSAO = 0x01;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const CABECALHO = 1 + IV_BYTES + TAG_BYTES;

export class SecretDecryptionError extends Error {
  override readonly name = 'SecretDecryptionError';
}

/**
 * Cifra segredos de plataforma (ex.: segredo TOTP de `users`, que é global e não tem chave
 * de tenant) com AES-256-GCM. O `context` entra como AAD: o cifrado só abre no mesmo
 * contexto (ex.: `user:<id>`). Formato: versão(1) ‖ IV(12) ‖ tag(16) ‖ conteúdo.
 */
export class SecretCipher {
  constructor(private readonly key: Buffer) {
    if (key.length !== 32) {
      throw new Error('a chave do SecretCipher deve ter 32 bytes');
    }
  }

  encrypt(plaintext: Buffer, context: string): Buffer {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const conteudo = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([Buffer.from([VERSAO]), iv, cipher.getAuthTag(), conteudo]);
  }

  decrypt(ciphertext: Buffer, context: string): Buffer {
    if (ciphertext.length <= CABECALHO || ciphertext.readUInt8(0) !== VERSAO) {
      throw new SecretDecryptionError('formato de segredo cifrado inválido');
    }
    const iv = ciphertext.subarray(1, 1 + IV_BYTES);
    const tag = ciphertext.subarray(1 + IV_BYTES, CABECALHO);
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
      decipher.setAAD(Buffer.from(context, 'utf8'));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ciphertext.subarray(CABECALHO)), decipher.final()]);
    } catch {
      throw new SecretDecryptionError('segredo cifrado não confere');
    }
  }
}
