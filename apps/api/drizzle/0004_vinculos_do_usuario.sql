-- Vínculos do usuário para a escolha do laboratório no login (RN-IDN-02; PLANEJAMENTO §6.1).
-- No login ainda não há tenant no contexto e o RLS de memberships esconde tudo. Em vez de
-- uma segunda política (o guardião exige uma só por tabela), uma função SECURITY DEFINER
-- estreita devolve apenas os vínculos ATIVOS de tenants ATIVOS do usuário informado, com os
-- campos mínimos. search_path fixo e EXECUTE só para o papel da aplicação.
-- Testada por apps/api/test/db/user-memberships.int-spec.ts.

CREATE FUNCTION auth_user_memberships(p_user uuid)
RETURNS TABLE (tenant_id uuid, membership_id uuid, member_type text, tenant_name text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT m.tenant_id, m.id, m.member_type, t.trade_name
    FROM public.memberships m
    JOIN public.tenants t ON t.id = m.tenant_id
   WHERE m.user_id = p_user AND m.status = 'ATIVO' AND t.status = 'ATIVO'
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION auth_user_memberships(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION auth_user_memberships(uuid) TO taxon_app;
