import { Injectable } from '@nestjs/common';
import { TenantDatabase } from '../../../core/db/tenant-database.js';
import type { UserAccount, UserAccountRepository } from '../domain/ports.js';

interface Linha {
  id: string;
  email: string;
  name: string;
  status: string;
  password_hash: string | null;
  mfa_enabled: boolean;
  mfa_secret_enc: Buffer | null;
}

const COLUNAS = 'id, email, name, status, password_hash, mfa_enabled, mfa_secret_enc';

const paraConta = (l: Linha): UserAccount => ({
  id: l.id,
  email: l.email,
  name: l.name,
  active: l.status === 'ATIVO',
  passwordHash: l.password_hash,
  mfaEnabled: l.mfa_enabled,
  mfaSecretEnc: l.mfa_secret_enc,
});

@Injectable()
export class PgUserAccounts implements UserAccountRepository {
  constructor(private readonly db: TenantDatabase) {}

  async findByEmail(email: string): Promise<UserAccount | undefined> {
    return await this.buscar(`SELECT ${COLUNAS} FROM users WHERE email = $1`, email);
  }

  async findById(id: string): Promise<UserAccount | undefined> {
    return await this.buscar(`SELECT ${COLUNAS} FROM users WHERE id = $1`, id);
  }

  private async buscar(sql: string, valor: string): Promise<UserAccount | undefined> {
    const { rows } = await this.db.runWithoutTenant((c) => c.query<Linha>(sql, [valor]));
    const linha = rows[0];
    return linha === undefined ? undefined : paraConta(linha);
  }
}
