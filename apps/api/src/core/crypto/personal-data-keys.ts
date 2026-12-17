import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Transaction } from '../db/unit-of-work.js';
import { KMS, RecordCipher, type Kms } from './envelope.js';
import { SecretCipher } from './secret-cipher.js';

/** Chaves de registro de um laboratório, com a chave dele já aberta. */
export class TenantKeyring {
  private readonly cipher: SecretCipher;

  constructor(
    tenantKey: Buffer,
    private readonly tenantId: string,
  ) {
    this.cipher = new SecretCipher(tenantKey);
  }

  /** Chave nova para o registro; `keyEnc` é gravado junto dele (ex.: `tutors.dek_enc`). */
  newRecord(recordId: string): { readonly cipher: RecordCipher; readonly keyEnc: Buffer } {
    const chave = randomBytes(32);
    return {
      cipher: new RecordCipher(chave, recordId),
      keyEnc: this.cipher.encrypt(chave, this.contexto(recordId)),
    };
  }

  openRecord(recordId: string, keyEnc: Buffer): RecordCipher {
    return new RecordCipher(this.cipher.decrypt(keyEnc, this.contexto(recordId)), recordId);
  }

  private contexto(recordId: string): string {
    return `${this.tenantId}:${recordId}`;
  }
}

/**
 * Chaves dos dados pessoais (PLANEJAMENTO §4.1), em envelope: o KMS embrulha a chave de
 * dados do laboratório (`tenants.data_key_enc`, criada no primeiro uso), que embrulha a
 * chave de cada registro. Apagar a chave de um registro o torna ilegível sem afetar os
 * demais (crypto-shredding).
 */
@Injectable()
export class PersonalDataKeys {
  constructor(@Inject(KMS) private readonly kms: Kms) {}

  async forTenant(tx: Transaction, tenantId: string): Promise<TenantKeyring> {
    return new TenantKeyring(await this.tenantKey(tx, tenantId), tenantId);
  }

  private async tenantKey(tx: Transaction, tenantId: string): Promise<Buffer> {
    const contexto = `tenant:${tenantId}`;
    const atual = await this.chaveGravada(tx, tenantId);
    if (atual !== null) {
      return await this.kms.unwrap(atual, contexto);
    }
    const nova = randomBytes(32);
    const { rowCount } = await tx.query(
      'UPDATE tenants SET data_key_enc = $2 WHERE id = $1 AND data_key_enc IS NULL',
      [tenantId, await this.kms.wrap(nova, contexto)],
    );
    if (rowCount === 1) {
      return nova;
    }
    // Outra transação gravou a chave primeiro: vale a dela.
    const vencedora = await this.chaveGravada(tx, tenantId);
    if (vencedora === null) {
      throw new Error('chave de dados do laboratório não encontrada');
    }
    return await this.kms.unwrap(vencedora, contexto);
  }

  private async chaveGravada(tx: Transaction, tenantId: string): Promise<Buffer | null> {
    const { rows } = await tx.query<{ data_key_enc: Buffer | null }>(
      'SELECT data_key_enc FROM tenants WHERE id = $1',
      [tenantId],
    );
    return rows[0]?.data_key_enc ?? null;
  }
}
