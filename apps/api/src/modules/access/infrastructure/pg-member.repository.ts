import { Injectable } from '@nestjs/common';
import type { MemberType, MemberView, Page, PageQuery, RecordStatus } from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { AccountExistsError, AlreadyMemberError } from '../domain/errors.js';
import type { MemberRepository } from '../domain/ports.js';

interface MemberRow {
  readonly membership_id: string;
  readonly user_id: string;
  readonly name: string;
  readonly email: string;
  readonly member_type: MemberType;
  readonly status: RecordStatus;
}

const SELECT = `
  SELECT m.id AS membership_id, m.user_id, u.name, u.email::text AS email,
         m.member_type, m.status
    FROM memberships m
    JOIN users u ON u.id = m.user_id`;

const toView = (r: MemberRow): MemberView => ({
  membershipId: r.membership_id,
  userId: r.user_id,
  name: r.name,
  email: r.email,
  memberType: r.member_type,
  status: r.status,
});

const violou = (erro: unknown, constraint: string): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23505' &&
  erro.constraint === constraint;

@Injectable()
export class PgMemberRepository implements MemberRepository {
  async isMember(tx: Transaction, email: string): Promise<boolean> {
    const { rows } = await tx.query(
      'SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email = $1',
      [email],
    );
    return rows.length > 0;
  }

  async userIdByEmail(tx: Transaction, email: string): Promise<string | undefined> {
    const { rows } = await tx.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
      email,
    ]);
    return rows[0]?.id;
  }

  async emailOf(tx: Transaction, userId: string): Promise<string | undefined> {
    const { rows } = await tx.query<{ email: string }>(
      'SELECT email::text AS email FROM users WHERE id = $1',
      [userId],
    );
    return rows[0]?.email;
  }

  async createUser(
    tx: Transaction,
    user: { id: string; email: string; name: string; passwordHash: string },
  ): Promise<void> {
    try {
      await tx.query('INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4)', [
        user.id,
        user.email,
        user.name,
        user.passwordHash,
      ]);
    } catch (erro) {
      if (violou(erro, 'users_email_uq')) {
        throw new AccountExistsError();
      }
      throw erro;
    }
  }

  async createMembership(
    tx: Transaction,
    tenantId: string,
    membership: { id: string; userId: string; memberType: MemberType },
  ): Promise<void> {
    try {
      await tx.query(
        `INSERT INTO memberships (tenant_id, id, user_id, member_type)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, membership.id, membership.userId, membership.memberType],
      );
    } catch (erro) {
      if (violou(erro, 'memberships_user_uq')) {
        throw new AlreadyMemberError();
      }
      throw erro;
    }
  }

  async findForUpdate(tx: Transaction, membershipId: string): Promise<MemberView | undefined> {
    const { rows } = await tx.query<MemberRow>(`${SELECT} WHERE m.id = $1 FOR UPDATE OF m`, [
      membershipId,
    ]);
    const row = rows[0];
    return row === undefined ? undefined : toView(row);
  }

  async setStatus(
    tx: Transaction,
    membershipId: string,
    status: RecordStatus,
  ): Promise<MemberView> {
    await tx.query('UPDATE memberships SET status = $2, updated_at = now() WHERE id = $1', [
      membershipId,
      status,
    ]);
    const { rows } = await tx.query<MemberRow>(`${SELECT} WHERE m.id = $1`, [membershipId]);
    const row = rows[0];
    if (row === undefined) {
      throw new Error('vínculo não retornado pelo banco');
    }
    return toView(row);
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<MemberView>> {
    const { rows } = await tx.query<MemberRow>(
      `${SELECT}
        WHERE $1::uuid IS NULL OR m.id > $1::uuid
        ORDER BY m.id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return {
      items,
      nextCursor: temMais ? (items.at(-1)?.membershipId ?? null) : null,
    };
  }
}
