import { Inject, Injectable } from '@nestjs/common';
import type {
  Page,
  PageQuery,
  PermissionAudience,
  PermissionCode,
  ProfileView,
} from '@taxon/shared';
import type { Transaction } from '../../../core/db/unit-of-work.js';
import { ID_GENERATOR, type IdGenerator } from '../../../core/ids/id-generator.js';
import { ProfileNameTakenError } from '../domain/errors.js';
import type { NewProfile, ProfileRepository } from '../domain/ports.js';

interface ProfileRow {
  readonly id: string;
  readonly name: string;
  readonly audience: PermissionAudience;
  readonly template_key: string | null;
  readonly is_active: boolean;
  readonly permissions: PermissionCode[];
}

const SELECT = `
  SELECT ap.id, ap.name, ap.audience, ap.template_key, ap.is_active,
         coalesce(array_agg(pp.permission_code ORDER BY pp.permission_code)
                    FILTER (WHERE pp.permission_code IS NOT NULL), '{}') AS permissions
    FROM access_profiles ap
    LEFT JOIN access_profile_permissions pp
           ON pp.tenant_id = ap.tenant_id AND pp.profile_id = ap.id`;

const toView = (r: ProfileRow): ProfileView => ({
  id: r.id,
  name: r.name,
  audience: r.audience,
  templateKey: r.template_key,
  isActive: r.is_active,
  permissions: r.permissions,
});

const nomeRepetido = (erro: unknown): boolean =>
  typeof erro === 'object' &&
  erro !== null &&
  'code' in erro &&
  'constraint' in erro &&
  erro.code === '23505' &&
  erro.constraint === 'access_profiles_name_uq';

async function traduzindo<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (erro) {
    if (nomeRepetido(erro)) {
      throw new ProfileNameTakenError();
    }
    throw erro;
  }
}

@Injectable()
export class PgProfileRepository implements ProfileRepository {
  constructor(@Inject(ID_GENERATOR) private readonly ids: IdGenerator) {}

  async create(tx: Transaction, tenantId: string, data: NewProfile): Promise<ProfileView> {
    const id = this.ids.next();
    await traduzindo(() =>
      tx.query(
        'INSERT INTO access_profiles (tenant_id, id, name, audience) VALUES ($1, $2, $3, $4)',
        [tenantId, id, data.name, data.audience],
      ),
    );
    return await this.replacePermissions(tx, tenantId, id, data.permissions);
  }

  async findForUpdate(tx: Transaction, id: string): Promise<ProfileView | undefined> {
    const { rows } = await tx.query('SELECT 1 FROM access_profiles WHERE id = $1 FOR UPDATE', [id]);
    return rows.length === 0 ? undefined : await this.load(tx, id);
  }

  async update(
    tx: Transaction,
    id: string,
    data: { readonly name: string; readonly isActive: boolean },
  ): Promise<ProfileView> {
    await traduzindo(() =>
      tx.query(
        `UPDATE access_profiles SET name = $2, is_active = $3, updated_at = now() WHERE id = $1`,
        [id, data.name, data.isActive],
      ),
    );
    return await this.load(tx, id);
  }

  async replacePermissions(
    tx: Transaction,
    tenantId: string,
    id: string,
    permissions: readonly PermissionCode[],
  ): Promise<ProfileView> {
    await tx.query('DELETE FROM access_profile_permissions WHERE profile_id = $1', [id]);
    await tx.query(
      `INSERT INTO access_profile_permissions (tenant_id, profile_id, permission_code)
       SELECT $1, $2, unnest($3::text[])`,
      [tenantId, id, permissions],
    );
    return await this.load(tx, id);
  }

  async list(tx: Transaction, page: PageQuery): Promise<Page<ProfileView>> {
    const { rows } = await tx.query<ProfileRow>(
      `${SELECT}
        WHERE $1::uuid IS NULL OR ap.id > $1::uuid
        GROUP BY ap.tenant_id, ap.id
        ORDER BY ap.id
        LIMIT $2`,
      [page.cursor ?? null, page.limit + 1],
    );
    const items = rows.slice(0, page.limit).map(toView);
    const temMais = rows.length > page.limit;
    return { items, nextCursor: temMais ? (items.at(-1)?.id ?? null) : null };
  }

  private async load(tx: Transaction, id: string): Promise<ProfileView> {
    const { rows } = await tx.query<ProfileRow>(
      `${SELECT} WHERE ap.id = $1 GROUP BY ap.tenant_id, ap.id`,
      [id],
    );
    const row = rows[0];
    if (row === undefined) {
      throw new Error('perfil não retornado pelo banco');
    }
    return toView(row);
  }
}
