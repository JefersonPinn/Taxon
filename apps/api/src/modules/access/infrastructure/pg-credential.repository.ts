import { Inject, Injectable } from '@nestjs/common';
import type {
  CredentialListQuery,
  CredentialStatus,
  CredentialView,
  Page,
  StoredCredentialStatus,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { CredentialNumberTakenError } from '../domain/errors.js';
import type { CredentialRepository, LockedCredential, NewCredential } from '../domain/ports.js';

interface CredentialRow {
  readonly id: string;
  readonly membership_id: string;
  readonly user_id: string;
  readonly user_name: string;
  readonly council: string;
  readonly uf: string;
  readonly number: string;
  readonly title: string | null;
  readonly stored_status: StoredCredentialStatus;
  readonly status: CredentialStatus;
  readonly verified_at: Date | null;
  readonly valid_until: string | null;
}

/** Hoje no fuso do laboratório: a mesma regra do guard de assinatura (PLANEJAMENTO §4.2). */
const HOJE = '(now() AT TIME ZONE t.timezone)::date';

const SELECT = `
  SELECT pc.id, m.id AS membership_id, pc.user_id, u.name AS user_name, pc.council, pc.uf, pc.number, pc.title,
         pc.status AS stored_status,
         CASE WHEN pc.status = 'VERIFICADA' AND pc.valid_until < ${HOJE}
              THEN 'EXPIRADA' ELSE pc.status END AS status,
         pc.verified_at, to_char(pc.valid_until, 'YYYY-MM-DD') AS valid_until
    FROM professional_credentials pc
    JOIN tenants t ON t.id = pc.tenant_id
    JOIN memberships m ON m.tenant_id = pc.tenant_id AND m.user_id = pc.user_id
    JOIN users u ON u.id = pc.user_id`;

const toView = (r: CredentialRow): CredentialView => ({
  id: r.id,
  membershipId: r.membership_id,
  userId: r.user_id,
  userName: r.user_name,
  council: r.council,
  uf: r.uf,
  number: r.number,
  title: r.title,
  status: r.status,
  verifiedAt: r.verified_at?.toISOString() ?? null,
  validUntil: r.valid_until,
});

const numeroRepetido = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23505' &&
  erro.constraint === 'professional_credentials_number_uq';

@Injectable()
export class PgCredentialRepository implements CredentialRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async userOfMembership(tx: Transaction, membershipId: string): Promise<string | undefined> {
    const { rows } = await tx.query<{ user_id: string }>(
      'SELECT user_id FROM memberships WHERE id = $1',
      [membershipId],
    );
    return rows[0]?.user_id;
  }

  async create(tx: Transaction, tenantId: string, data: NewCredential): Promise<CredentialView> {
    const id = this.ids.next();
    try {
      await tx.query(
        `INSERT INTO professional_credentials (tenant_id, id, user_id, council, uf, number, title)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [tenantId, id, data.userId, data.council, data.uf, data.number, data.title],
      );
    } catch (erro) {
      if (numeroRepetido(erro)) {
        throw new CredentialNumberTakenError();
      }
      throw erro;
    }
    return await this.load(tx, id);
  }

  async findForUpdate(tx: Transaction, id: string): Promise<LockedCredential | undefined> {
    const { rows } = await tx.query<CredentialRow>(`${SELECT} WHERE pc.id = $1 FOR UPDATE OF pc`, [
      id,
    ]);
    const row = rows[0];
    return row === undefined ? undefined : { view: toView(row), storedStatus: row.stored_status };
  }

  async verify(
    tx: Transaction,
    id: string,
    verifiedBy: string,
    validUntil: string | null,
  ): Promise<CredentialView> {
    await tx.query(
      `UPDATE professional_credentials
          SET status = 'VERIFICADA', verified_by = $2, verified_at = now(),
              valid_until = $3::date, updated_at = now()
        WHERE id = $1`,
      [id, verifiedBy, validUntil],
    );
    return await this.load(tx, id);
  }

  async suspend(tx: Transaction, id: string): Promise<CredentialView> {
    await tx.query(
      `UPDATE professional_credentials SET status = 'SUSPENSA', updated_at = now() WHERE id = $1`,
      [id],
    );
    return await this.load(tx, id);
  }

  async isPast(tx: Transaction, date: string): Promise<boolean> {
    const { rows } = await tx.query<{ passou: boolean }>(
      `SELECT $1::date < ${HOJE} AS passou
         FROM tenants t WHERE t.id = nullif(current_setting('app.tenant_id', true), '')::uuid`,
      [date],
    );
    return rows[0]?.passou === true;
  }

  async list(tx: Transaction, query: CredentialListQuery): Promise<Page<CredentialView>> {
    const { rows } = await tx.query<CredentialRow>(
      `${SELECT}
        WHERE ($1::uuid IS NULL OR pc.id > $1::uuid)
          AND ($2::uuid IS NULL OR m.id = $2::uuid)
        ORDER BY pc.id
        LIMIT $3`,
      [query.cursor ?? null, query.membershipId ?? null, query.limit + 1],
    );
    const items = rows.slice(0, query.limit).map(toView);
    const temMais = rows.length > query.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  private async load(tx: Transaction, id: string): Promise<CredentialView> {
    const { rows } = await tx.query<CredentialRow>(`${SELECT} WHERE pc.id = $1`, [id]);
    const row = rows[0];
    if (row === undefined) {
      throw new Error('credencial não retornada pelo banco');
    }
    return toView(row);
  }
}
