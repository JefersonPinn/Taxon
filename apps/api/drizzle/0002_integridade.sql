-- Regras de integridade que o Drizzle não gera (PLANEJAMENTO §7 e §13; CLAUDE.md §6.4).
-- Testadas por apps/api/test/db/*.int-spec.ts.

------------------------------------------------------------------------------------------
-- 1. Vigência sem sobreposição (RN-RANGE-01)
------------------------------------------------------------------------------------------
ALTER TABLE reference_ranges ADD CONSTRAINT reference_ranges_no_overlap EXCLUDE USING gist (
  tenant_id WITH =,
  analyte_id WITH =,
  species_id WITH =,
  sex WITH =,
  int4range(coalesce(min_age_months, 0), max_age_months, '[)') WITH &&,
  tstzrange(valid_from, valid_to, '[)') WITH &&
);
--> statement-breakpoint
ALTER TABLE price_table_items ADD CONSTRAINT price_table_items_no_overlap EXCLUDE USING gist (
  tenant_id WITH =,
  price_table_id WITH =,
  exam_id WITH =,
  tstzrange(valid_from, valid_to, '[)') WITH &&
);
--> statement-breakpoint

------------------------------------------------------------------------------------------
-- 2. Append-only (RN-AUD-01, RN-REP-05): trigger por statement dispara mesmo sem linhas.
------------------------------------------------------------------------------------------
CREATE FUNCTION taxon_forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY: a tabela % não aceita %', TG_TABLE_NAME, TG_OP;
END
$$;
--> statement-breakpoint
CREATE FUNCTION taxon_make_append_only(tabela regclass) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  nome text := (SELECT relname FROM pg_class WHERE oid = tabela);
BEGIN
  EXECUTE format(
    'CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION taxon_forbid_mutation()',
    nome || '_append_only', tabela);
END
$$;
--> statement-breakpoint
SELECT taxon_make_append_only(t) FROM unnest(ARRAY[
  'audit_logs', 'access_logs', 'lab_reports', 'lab_report_artifacts', 'sample_custody_events',
  'critical_communications', 'notifiable_disease_reports', 'contact_consents', 'support_access_grants'
]::regclass[]) AS t;
--> statement-breakpoint

------------------------------------------------------------------------------------------
-- 3. Horário do servidor (ALCOA: Contemporâneo; RN-AUD-04, RN-SMP-07)
------------------------------------------------------------------------------------------
CREATE FUNCTION taxon_force_server_time() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- TG_ARGV[0] = nome da coluna de timestamp; o valor enviado pelo cliente é ignorado.
  NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], now()));
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER access_logs_server_time BEFORE INSERT ON access_logs
  FOR EACH ROW EXECUTE FUNCTION taxon_force_server_time('occurred_at');
--> statement-breakpoint
CREATE TRIGGER sample_custody_events_server_time BEFORE INSERT ON sample_custody_events
  FOR EACH ROW EXECUTE FUNCTION taxon_force_server_time('occurred_at');
--> statement-breakpoint
CREATE TRIGGER contact_consents_server_time BEFORE INSERT ON contact_consents
  FOR EACH ROW EXECUTE FUNCTION taxon_force_server_time('occurred_at');
--> statement-breakpoint
CREATE TRIGGER lab_reports_server_time BEFORE INSERT ON lab_reports
  FOR EACH ROW EXECUTE FUNCTION taxon_force_server_time('signed_at');
--> statement-breakpoint
CREATE TRIGGER samples_server_time BEFORE INSERT ON samples
  FOR EACH ROW EXECUTE FUNCTION taxon_force_server_time('received_at');
--> statement-breakpoint
CREATE TRIGGER exam_results_server_time BEFORE INSERT ON exam_results
  FOR EACH ROW EXECUTE FUNCTION taxon_force_server_time('entered_at');
--> statement-breakpoint
CREATE TRIGGER domain_events_server_time BEFORE INSERT ON domain_events
  FOR EACH ROW EXECUTE FUNCTION taxon_force_server_time('occurred_at');
--> statement-breakpoint

------------------------------------------------------------------------------------------
-- 4. Imutabilidade condicional
------------------------------------------------------------------------------------------
-- 4.1 Resultado travado após assinatura (RN-RES-03)
CREATE FUNCTION exam_results_guard_lock() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.is_locked THEN
    RAISE EXCEPTION 'RESULT_LOCKED: resultado % está travado; corrija por retificação', OLD.id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER exam_results_lock BEFORE UPDATE OR DELETE ON exam_results
  FOR EACH ROW EXECUTE FUNCTION exam_results_guard_lock();
--> statement-breakpoint

-- 4.2 Vigência: só é possível encerrar (valid_to) uma linha aberta (RN-RANGE-10)
CREATE FUNCTION taxon_only_close_validity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE: linhas de % não podem ser apagadas; encerre a vigência', TG_TABLE_NAME;
  END IF;
  IF OLD.valid_to IS NOT NULL THEN
    RAISE EXCEPTION 'IMMUTABLE: a vigência desta linha de % já foi encerrada', TG_TABLE_NAME;
  END IF;
  IF (to_jsonb(NEW) - 'valid_to') IS DISTINCT FROM (to_jsonb(OLD) - 'valid_to') THEN
    RAISE EXCEPTION 'IMMUTABLE: em % só é permitido encerrar a vigência (valid_to)', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER reference_ranges_validity BEFORE UPDATE OR DELETE ON reference_ranges
  FOR EACH ROW EXECUTE FUNCTION taxon_only_close_validity();
--> statement-breakpoint
CREATE TRIGGER price_table_items_validity BEFORE UPDATE OR DELETE ON price_table_items
  FOR EACH ROW EXECUTE FUNCTION taxon_only_close_validity();
--> statement-breakpoint

-- 4.3 Lote de faturamento fechado (RN-BIL-04)
CREATE FUNCTION billing_batches_guard_closed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'BATCH_CLOSED: o lote % está % e não pode ser alterado', OLD.id, OLD.status;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER billing_batches_closed BEFORE UPDATE OR DELETE ON billing_batches
  FOR EACH ROW EXECUTE FUNCTION billing_batches_guard_closed();
--> statement-breakpoint
CREATE FUNCTION billing_batch_items_guard_closed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  linha billing_batch_items;
  situacao text;
BEGIN
  FOREACH linha IN ARRAY (
    CASE TG_OP
      WHEN 'INSERT' THEN ARRAY[NEW]
      WHEN 'DELETE' THEN ARRAY[OLD]
      ELSE ARRAY[OLD, NEW]
    END
  ) LOOP
    SELECT status INTO situacao FROM billing_batches
     WHERE tenant_id = linha.tenant_id AND id = linha.batch_id;
    IF situacao IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'BATCH_CLOSED: o lote % está % e não aceita mudanças de itens',
        linha.batch_id, coalesce(situacao, 'inexistente');
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER billing_batch_items_closed BEFORE INSERT OR UPDATE OR DELETE ON billing_batch_items
  FOR EACH ROW EXECUTE FUNCTION billing_batch_items_guard_closed();
--> statement-breakpoint

------------------------------------------------------------------------------------------
-- 5. Cadeia de hash da auditoria por tenant (RN-AUD-04, RN-AUD-06)
------------------------------------------------------------------------------------------
CREATE FUNCTION audit_row_hash(r audit_logs) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT encode(sha256(convert_to(
    r.prev_hash || '|' || jsonb_build_object(
      'tenant_id', r.tenant_id,
      'id', r.id,
      'seq', r.seq,
      'entity_name', r.entity_name,
      'entity_id', r.entity_id,
      'action', r.action,
      'actor_user_id', r.actor_user_id,
      'actor_membership_id', r.actor_membership_id,
      'permission_used', r.permission_used,
      'granting_profiles', r.granting_profiles,
      'scope_used', r.scope_used,
      'credential_snapshot', r.credential_snapshot,
      'occurred_at', to_char(r.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'reason', r.reason,
      'old_data', r.old_data,
      'new_data', r.new_data,
      'request_id', r.request_id,
      'ip', host(r.ip),
      'user_agent', r.user_agent
    )::text, 'UTF8')), 'hex')
$$;
--> statement-breakpoint
CREATE FUNCTION audit_logs_chain() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  ultimo record;
BEGIN
  -- Serializa as inserções do mesmo tenant; a leitura seguinte (nova snapshot em READ
  -- COMMITTED) já enxerga a linha confirmada por quem segurava o lock.
  PERFORM pg_advisory_xact_lock(hashtextextended('audit_logs:' || NEW.tenant_id::text, 0));
  SELECT seq, row_hash INTO ultimo
    FROM audit_logs
   WHERE tenant_id = NEW.tenant_id
   ORDER BY seq DESC
   LIMIT 1;
  NEW.seq := coalesce(ultimo.seq, 0) + 1;
  NEW.prev_hash := coalesce(ultimo.row_hash, repeat('0', 64));
  NEW.occurred_at := now();
  NEW.row_hash := audit_row_hash(NEW);
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_chain BEFORE INSERT ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_chain();
--> statement-breakpoint
-- Retorna o seq da primeira linha quebrada da cadeia do tenant, ou NULL se íntegra.
CREATE FUNCTION audit_verify_chain(p_tenant uuid) RETURNS bigint
LANGUAGE plpgsql STABLE AS $$
DECLARE
  r audit_logs;
  esperado_seq bigint := 1;
  esperado_prev text := repeat('0', 64);
BEGIN
  FOR r IN SELECT * FROM audit_logs WHERE tenant_id = p_tenant ORDER BY seq LOOP
    IF r.seq <> esperado_seq OR r.prev_hash <> esperado_prev OR r.row_hash <> audit_row_hash(r) THEN
      RETURN r.seq;
    END IF;
    esperado_seq := esperado_seq + 1;
    esperado_prev := r.row_hash;
  END LOOP;
  RETURN NULL;
END
$$;
--> statement-breakpoint

------------------------------------------------------------------------------------------
-- 6. Privilégios do papel da aplicação (mínimo privilégio; CLAUDE.md §6.1)
------------------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO taxon_app;
--> statement-breakpoint
GRANT SELECT ON permissions, platform_admins TO taxon_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON users, user_sessions, tenants TO taxon_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON
  audit_logs, access_logs, lab_reports, lab_report_artifacts, sample_custody_events,
  critical_communications, notifiable_disease_reports, contact_consents, support_access_grants
TO taxon_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  memberships, lab_units, access_profiles, access_profile_permissions, membership_profiles,
  professional_credentials, clinics, clinic_branches, tenant_counters, files, species,
  sample_types, analytes, exams, exam_analytes, reference_ranges, price_tables,
  price_table_items, tutors, patients, exam_orders, exam_order_items, samples,
  sample_order_items, exam_results, domain_events, notification_logs, in_app_notifications,
  notification_settings, billing_batches, billing_batch_items, billing_adjustments
TO taxon_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION audit_verify_chain(uuid) TO taxon_app;
