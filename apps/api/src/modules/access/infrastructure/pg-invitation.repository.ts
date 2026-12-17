import { Inject, Injectable } from '@nestjs/common';
import {
  assignProfileRequestSchema,
  type InvitationStatus,
  type InvitationView,
  type MemberType,
  type Page,
  type PageQuery,
} from '@taxon/shared';
import { TenantDatabase } from '../../../core/db/tenant-database.js';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import type { InvitationLookup, InvitationRepository, NewInvitation } from '../domain/ports.js';

interface InvitationRow {
  readonly id: string;
  readonly email: string;
  readonly member_type: MemberType;
  readonly profiles: unknown;
  readonly status: InvitationStatus;
  readonly expires_at: Date;
  readonly created_at: Date;
}

const STATUS = `
  CASE
    WHEN accepted_at IS NOT NULL THEN 'ACEITO'
    WHEN revoked_at IS NOT NULL THEN 'REVOGADO'
    WHEN expires_at <= now() THEN 'EXPIRADO'
    ELSE 'PENDENTE'
  END`;

const SELECT = `
  SELECT id, email::text AS email, member_type, profiles, ${STATUS} AS status,
         expires_at, created_at
    FROM user_invitations`;

const perfis = assignProfileRequestSchema.array();

const toView = (r: InvitationRow): InvitationView => ({
  id: r.id,
  email: r.email,
  memberType: r.member_type,
  profiles: perfis.parse(r.profiles),
  status: r.status,
  expiresAt: r.expires_at.toISOString(),
  createdAt: r.created_at.toISOString(),
});

@Injectable()
export class PgInvitationRepository implements InvitationRepository {
  constructor(
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    private readonly db: TenantDatabase,
  ) {}

  async lockEmail(tx: Transaction, email: string): Promise<void> {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('user_invitations:' || lower($1)))", [
      email,
    ]);
  }

  async hasPending(tx: Transaction, email: string): Promise<boolean> {
    const { rows } = await tx.query(
      `SELECT 1 FROM user_invitations
        WHERE email = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
      [email],
    );
    return rows.length > 0;
  }

  async create(tx: Transaction, tenantId: string, data: NewInvitation): Promise<InvitationView> {
    const id = this.ids.next();
    await tx.query(
      `INSERT INTO user_invitations
         (tenant_id, id, email, member_type, profiles, token_hash, invited_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        tenantId,
        id,
        data.email,
        data.memberType,
        JSON.stringify(data.profiles),
        data.tokenHash,
        data.invitedBy,
      ],
    );
    return await this.load(tx, id);
  }

  async findForUpdate(tx: Transaction, id: string): Promise<InvitationView | undefined> {
    const { rows } = await tx.query<InvitationRow>(`${SELECT} WHERE id = $1 FOR UPDATE`, [id]);
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async revoke(tx: Transaction, id: string, userId: string): Promise<InvitationView> {
    await tx.query(
      'UPDATE user_invitations SET revoked_at = now(), revoked_by = $2 WHERE id = $1',
      [id, userId],
    );
    return await this.load(tx, id);
  }

  async markAccepted(tx: Transaction, id: string, userId: string): Promise<void> {
    await tx.query(
      'UPDATE user_invitations SET accepted_at = now(), accepted_by = $2 WHERE id = $1',
      [id, userId],
    );
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<InvitationView>> {
    const { rows } = await tx.query<InvitationRow>(
      `${SELECT}
        WHERE $1::uuid IS NULL OR id > $1::uuid
        ORDER BY id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  async findByTokenHash(tokenHash: string): Promise<InvitationLookup | undefined> {
    const { rows } = await this.db.runWithoutTenant((c) =>
      c.query<{
        tenant_id: string;
        invitation_id: string;
        email: string;
        status: InvitationStatus;
      }>('SELECT tenant_id, invitation_id, email, status FROM auth_invitation_by_token($1)', [
        tokenHash,
      ]),
    );
    const row = rows[0];
    return (
      row && {
        tenantId: row.tenant_id,
        invitationId: row.invitation_id,
        email: row.email,
        status: row.status,
      }
    );
  }

  private async load(tx: Transaction, id: string): Promise<InvitationView> {
    const { rows } = await tx.query<InvitationRow>(`${SELECT} WHERE id = $1`, [id]);
    const row = rows[0];
    if (row === undefined) {
      throw new Error('convite não retornado pelo banco');
    }
    return toView(row);
  }
}
