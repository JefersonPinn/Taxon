import { Inject, Injectable } from '@nestjs/common';
import { TenantDatabase } from '../../../core/db/tenant-database.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type { NewSession, RotateResult, SessionStore } from '../domain/ports.js';

/** Duração máxima da sessão, contada do login; a troca do refresh herda o prazo (PLANEJAMENTO §5.2). */
export const REFRESH_TTL_SECONDS = 12 * 60 * 60;

interface Atual {
  user_id: string;
  tenant_id: string;
  family_id: string;
  expires_at: Date;
  revogada: boolean;
  expirada: boolean;
  ip: string | null;
  user_agent: string | null;
}

/** `expires_at` e `revoked_at` vêm do relógio do banco (CLAUDE.md §4.3). */
@Injectable()
export class PgSessionStore implements SessionStore {
  constructor(
    private readonly db: TenantDatabase,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async create(s: NewSession): Promise<void> {
    await this.db.runWithoutTenant((c) =>
      c.query(
        `INSERT INTO user_sessions
           (id, user_id, tenant_id, refresh_token_hash, family_id, expires_at, ip, user_agent)
         VALUES ($1, $2, $3, $4, $1, now() + make_interval(secs => $5), $6, $7)`,
        [
          this.ids.next(),
          s.userId,
          s.tenantId,
          s.tokenHash,
          REFRESH_TTL_SECONDS,
          s.ip,
          s.userAgent,
        ],
      ),
    );
  }

  async rotate(tokenHash: string, newTokenHash: string, tenantId?: string): Promise<RotateResult> {
    const destino = (atual: Atual) => tenantId ?? atual.tenant_id;
    return await this.db.runWithoutTenant(async (c) => {
      const { rows } = await c.query<Atual>(
        `SELECT user_id, tenant_id, family_id, expires_at, ip, user_agent,
                revoked_at IS NOT NULL AS revogada, expires_at <= now() AS expirada
           FROM user_sessions WHERE refresh_token_hash = $1 FOR UPDATE`,
        [tokenHash],
      );
      const atual = rows[0];
      if (atual === undefined || atual.expirada) {
        return { status: 'INVALID' };
      }
      if (atual.revogada) {
        await c.query(
          'UPDATE user_sessions SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL',
          [atual.family_id],
        );
        return { status: 'REUSED' };
      }
      await c.query('UPDATE user_sessions SET revoked_at = now() WHERE refresh_token_hash = $1', [
        tokenHash,
      ]);
      await c.query(
        `INSERT INTO user_sessions
           (id, user_id, tenant_id, refresh_token_hash, family_id, expires_at, ip, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          this.ids.next(),
          atual.user_id,
          destino(atual),
          newTokenHash,
          atual.family_id,
          atual.expires_at,
          atual.ip,
          atual.user_agent,
        ],
      );
      return { status: 'OK', userId: atual.user_id, tenantId: destino(atual) };
    });
  }

  async ownerOf(tokenHash: string): Promise<string | undefined> {
    const { rows } = await this.db.runWithoutTenant((c) =>
      c.query<{ user_id: string }>(
        'SELECT user_id FROM user_sessions WHERE refresh_token_hash = $1',
        [tokenHash],
      ),
    );
    return rows[0]?.user_id;
  }

  async revokeFamily(tokenHash: string): Promise<void> {
    await this.db.runWithoutTenant((c) =>
      c.query(
        `UPDATE user_sessions SET revoked_at = now()
          WHERE revoked_at IS NULL
            AND family_id = (SELECT family_id FROM user_sessions WHERE refresh_token_hash = $1)`,
        [tokenHash],
      ),
    );
  }
}
