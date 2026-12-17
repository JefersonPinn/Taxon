-- Tipo do vínculo × audiência do perfil (RN-PRM-05; PLANEJAMENTO §6.2): vínculo de clínica só
-- recebe perfil CLINIC e vínculo do laboratório só recebe perfil LAB. Sem isso, um usuário de
-- clínica com perfil LAB ganharia permissões do laboratório.
-- Testada por apps/api/test/db/profile-audience.int-spec.ts.

CREATE OR REPLACE FUNCTION membership_profiles_audience() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  perfil text;
  vinculo text;
BEGIN
  SELECT audience INTO perfil FROM access_profiles
   WHERE tenant_id = NEW.tenant_id AND id = NEW.profile_id FOR SHARE;
  SELECT member_type INTO vinculo FROM memberships
   WHERE tenant_id = NEW.tenant_id AND id = NEW.membership_id FOR SHARE;
  IF perfil IS NOT NULL AND NOT taxon_scope_allowed(perfil, NEW.scope_type) THEN
    RAISE EXCEPTION 'PROFILE_AUDIENCE_MISMATCH: escopo % não cabe em perfil %',
      NEW.scope_type, perfil;
  END IF;
  IF perfil IS NOT NULL AND vinculo IS NOT NULL AND perfil <> vinculo THEN
    RAISE EXCEPTION 'PROFILE_AUDIENCE_MISMATCH: perfil % não cabe em vínculo %', perfil, vinculo;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint

CREATE FUNCTION memberships_member_type_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM membership_profiles mp
      JOIN access_profiles ap ON ap.tenant_id = mp.tenant_id AND ap.id = mp.profile_id
     WHERE mp.tenant_id = NEW.tenant_id AND mp.membership_id = NEW.id
       AND ap.audience <> NEW.member_type
  ) THEN
    RAISE EXCEPTION 'PROFILE_AUDIENCE_MISMATCH: o vínculo % tem perfis incompatíveis com %',
      NEW.id, NEW.member_type;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER memberships_member_type_change BEFORE UPDATE OF member_type ON memberships
  FOR EACH ROW WHEN (OLD.member_type IS DISTINCT FROM NEW.member_type)
  EXECUTE FUNCTION memberships_member_type_change();
