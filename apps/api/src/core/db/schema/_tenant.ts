import { uuid } from 'drizzle-orm/pg-core';
import { tenants } from './platform.js';

/** `tenant_id uuid NOT NULL REFERENCES tenants(id)` — obrigatório em toda tabela de domínio. */
export const tenantColumn = () =>
  uuid()
    .notNull()
    .references(() => tenants.id);
