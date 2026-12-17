import { SecretCipher } from './secret-cipher.js';

/**
 * Porta do KMS (CLAUDE.md §4.3): embrulha a chave de dados de cada laboratório. Em dev e
 * teste é a `LocalKms`; em produção, um KMS real (Fase 8).
 */
export interface Kms {
  wrap(key: Buffer, context: string): Promise<Buffer>;
  unwrap(wrapped: Buffer, context: string): Promise<Buffer>;
}

export const KMS = Symbol('Kms');

/** KMS local com uma chave mestra da configuração; o contexto entra como AAD. */
export class LocalKms implements Kms {
  private readonly cipher: SecretCipher;

  constructor(masterKey: Buffer) {
    this.cipher = new SecretCipher(masterKey);
  }

  wrap(key: Buffer, context: string): Promise<Buffer> {
    return Promise.resolve(this.cipher.encrypt(key, context));
  }

  async unwrap(wrapped: Buffer, context: string): Promise<Buffer> {
    return await Promise.resolve().then(() => this.cipher.decrypt(wrapped, context));
  }
}

/**
 * Cifra os campos pessoais de um registro com a chave própria dele (PLANEJAMENTO §4.1).
 * O contexto de cada campo é `registro:campo`, então um cifrado não abre em outro lugar.
 * Destruir a chave do registro deixa todos os campos dele ilegíveis (crypto-shredding).
 */
export class RecordCipher {
  private readonly cipher: SecretCipher;

  constructor(
    key: Buffer,
    private readonly recordId: string,
  ) {
    this.cipher = new SecretCipher(key);
  }

  seal(field: string, value: string | null): Buffer | null {
    return value === null
      ? null
      : this.cipher.encrypt(Buffer.from(value, 'utf8'), `${this.recordId}:${field}`);
  }

  open(field: string, value: Buffer | null): string | null {
    return value === null
      ? null
      : this.cipher.decrypt(value, `${this.recordId}:${field}`).toString('utf8');
  }
}
