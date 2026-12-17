/**
 * Catálogo das tabelas do banco (PLANEJAMENTO §7). É a lista de referência usada pelos
 * testes guardiões: toda tabela criada precisa estar aqui, e toda tabela daqui precisa
 * existir — com as garantias da sua categoria (CLAUDE.md §6.1 e §6.4).
 */

/** Tabelas globais da plataforma, sem tenant_id. */
export const PLATFORM_TABLES = [
  'users',
  'user_sessions',
  'platform_admins',
  'tenants',
  'permissions',
] as const;

/** Tabelas de domínio: tenant_id NOT NULL, PK iniciando por tenant_id, FKs compostas e RLS. */
export const TENANT_TABLES = [
  'support_access_grants',
  'memberships',
  'user_invitations',
  'lab_units',
  'access_profiles',
  'access_profile_permissions',
  'membership_profiles',
  'professional_credentials',
  'clinics',
  'clinic_branches',
  'tenant_counters',
  'files',
  'species',
  'sample_types',
  'analytes',
  'exams',
  'exam_analytes',
  'reference_ranges',
  'price_tables',
  'price_table_items',
  'tutors',
  'patients',
  'exam_orders',
  'exam_order_items',
  'samples',
  'sample_order_items',
  'sample_custody_events',
  'exam_results',
  'critical_communications',
  'notifiable_disease_reports',
  'lab_reports',
  'lab_report_artifacts',
  'domain_events',
  'notification_logs',
  'in_app_notifications',
  'notification_settings',
  'contact_consents',
  'billing_batches',
  'billing_batch_items',
  'billing_adjustments',
  'audit_logs',
  'access_logs',
] as const;

/** Append-only: sem UPDATE/DELETE/TRUNCATE (trigger + privilégio). */
export const APPEND_ONLY_TABLES = [
  'audit_logs',
  'access_logs',
  'lab_reports',
  'lab_report_artifacts',
  'sample_custody_events',
  'critical_communications',
  'notifiable_disease_reports',
  'contact_consents',
  'support_access_grants',
] as const satisfies readonly (typeof TENANT_TABLES)[number][];

/** Papel de banco usado pela aplicação: sem BYPASSRLS, sujeito às políticas de tenant. */
export const APP_DB_ROLE = 'taxon_app';
