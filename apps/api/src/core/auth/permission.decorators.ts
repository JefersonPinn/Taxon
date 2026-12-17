import { SetMetadata, type Type } from '@nestjs/common';
import type { PermissionCode, ResourceScope } from '@taxon/shared';
import type { AuthenticatedRequest } from './request-auth.js';

/** Metadados lidos pelos guards e pelo guardião de rotas (CLAUDE.md §6.2). */
export const PERMISSION_METADATA = 'taxon:permission';
export const PUBLIC_METADATA = 'taxon:public';
export const AUTHENTICATED_METADATA = 'taxon:authenticated';

/**
 * Informa o escopo do recurso (unidades, clínica, filial) a partir do request. Recurso que o
 * tenant não enxerga (RLS) deve lançar `NotFoundException` — 404 sem vazar existência.
 * Sem resolver, o recurso é de nível tenant.
 */
export interface ResourceResolver {
  resolve(request: AuthenticatedRequest): Promise<ResourceScope>;
}

export interface PermissionRequirement {
  readonly code: PermissionCode;
  readonly resolver?: Type<ResourceResolver>;
}

export const RequirePermission = (code: PermissionCode, resolver?: Type<ResourceResolver>) =>
  SetMetadata<string, PermissionRequirement>(
    PERMISSION_METADATA,
    resolver === undefined ? { code } : { code, resolver },
  );

export const Public = () => SetMetadata(PUBLIC_METADATA, true);

/**
 * Exige sessão válida, mas nenhuma permissão: dados do próprio usuário (ex.: `GET /me`) e
 * leitura do catálogo técnico do tenant (PLANEJAMENTO §15).
 */
export const Authenticated = () => SetMetadata(AUTHENTICATED_METADATA, true);
