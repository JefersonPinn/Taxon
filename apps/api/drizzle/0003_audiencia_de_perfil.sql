-- Audiência de perfil (RN-PRM-05; PLANEJAMENTO §6.2): o perfil só aceita permissões da sua
-- audiência e escopos compatíveis (LAB → TENANT/LAB_UNIT; CLINIC → CLINIC/CLINIC_BRANCH).
-- Mesma regra de packages/shared/src/permissions/profile-rules.ts, aplicada também no banco.
-- Testada por apps/api/test/db/profile-audience.int-spec.ts.

CREATE FUNCTION taxon_scope_allowed(audience text, scope_type text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE audience
    WHEN 'LAB' THEN scope_type IN ('TENANT', 'LAB_UNIT')
    WHEN 'CLINIC' THEN scope_type IN ('CLINIC', 'CLINIC_BRANCH')
    ELSE false
  END
$$;
--> statement-breakpoint

-- FOR SHARE no perfil: bloqueia uma troca de audiência concorrente até o fim da transação.
CREATE FUNCTION access_profile_permissions_audience() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  perfil text;
  permissao text;
BEGIN
  SELECT audience INTO perfil FROM access_profiles
   WHERE tenant_id = NEW.tenant_id AND id = NEW.profile_id FOR SHARE;
  SELECT audience INTO permissao FROM permissions WHERE code = NEW.permission_code;
  -- Perfil ou permissão inexistente: deixa a FK reportar.
  IF perfil IS NOT NULL AND permissao IS NOT NULL AND perfil <> permissao THEN
    RAISE EXCEPTION 'PROFILE_AUDIENCE_MISMATCH: a permissão % (%) não cabe em perfil %',
      NEW.permission_code, permissao, perfil;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER access_profile_permissions_audience BEFORE INSERT OR UPDATE ON access_profile_permissions
  FOR EACH ROW EXECUTE FUNCTION access_profile_permissions_audience();
--> statement-breakpoint

CREATE FUNCTION membership_profiles_audience() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  perfil text;
BEGIN
  SELECT audience INTO perfil FROM access_profiles
   WHERE tenant_id = NEW.tenant_id AND id = NEW.profile_id FOR SHARE;
  IF perfil IS NOT NULL AND NOT taxon_scope_allowed(perfil, NEW.scope_type) THEN
    RAISE EXCEPTION 'PROFILE_AUDIENCE_MISMATCH: escopo % não cabe em perfil %',
      NEW.scope_type, perfil;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER membership_profiles_audience BEFORE INSERT OR UPDATE ON membership_profiles
  FOR EACH ROW EXECUTE FUNCTION membership_profiles_audience();
--> statement-breakpoint

CREATE FUNCTION access_profiles_audience_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM access_profile_permissions pp
      JOIN permissions p ON p.code = pp.permission_code
     WHERE pp.tenant_id = NEW.tenant_id AND pp.profile_id = NEW.id AND p.audience <> NEW.audience
  ) OR EXISTS (
    SELECT 1 FROM membership_profiles mp
     WHERE mp.tenant_id = NEW.tenant_id AND mp.profile_id = NEW.id
       AND NOT taxon_scope_allowed(NEW.audience, mp.scope_type)
  ) THEN
    RAISE EXCEPTION 'PROFILE_AUDIENCE_MISMATCH: o perfil % tem permissões ou atribuições incompatíveis com %',
      NEW.id, NEW.audience;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER access_profiles_audience_change BEFORE UPDATE OF audience ON access_profiles
  FOR EACH ROW WHEN (OLD.audience IS DISTINCT FROM NEW.audience)
  EXECUTE FUNCTION access_profiles_audience_change();
