CREATE TABLE "user_invitations" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"email" "citext" NOT NULL,
	"member_type" text NOT NULL,
	"profiles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"token_hash" char(64) NOT NULL,
	"invited_by" uuid NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '7 days' NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_invitations_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "user_invitations_token_uq" UNIQUE("token_hash"),
	CONSTRAINT "user_invitations_member_type_ck" CHECK ("user_invitations"."member_type" IN ('LAB', 'CLINIC')),
	CONSTRAINT "user_invitations_token_hash_ck" CHECK ("user_invitations"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "user_invitations_outcome_ck" CHECK (("user_invitations"."accepted_at" IS NULL OR "user_invitations"."revoked_at" IS NULL)
      AND ("user_invitations"."accepted_at" IS NULL) = ("user_invitations"."accepted_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "user_invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_invitations" ADD CONSTRAINT "user_invitations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_invitations" ADD CONSTRAINT "user_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_invitations" ADD CONSTRAINT "user_invitations_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_invitations" ADD CONSTRAINT "user_invitations_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_invitations_email_idx" ON "user_invitations" USING btree ("tenant_id","email");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "user_invitations" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- Mesmos privilégios das tabelas mutáveis (guardião de schema); a aplicação não apaga convite.
GRANT SELECT, INSERT, UPDATE, DELETE ON user_invitations TO taxon_app;
--> statement-breakpoint

-- Aceite do convite (RN-IDN-08; PLANEJAMENTO §6.1): o convidado chega só com o token, sem
-- tenant no contexto, e o RLS esconde o convite. Como em auth_user_memberships, uma função
-- SECURITY DEFINER estreita acha o convite pelo hash do token, em tenant ativo, e devolve só
-- o necessário para abrir a transação no tenant certo. O status usa o relógio do banco.
-- Testada por apps/api/test/db/user-invitations.int-spec.ts.
CREATE FUNCTION auth_invitation_by_token(p_token_hash text)
RETURNS TABLE (tenant_id uuid, invitation_id uuid, email text, member_type text, status text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT i.tenant_id, i.id, i.email::text, i.member_type,
         CASE
           WHEN i.accepted_at IS NOT NULL THEN 'ACEITO'
           WHEN i.revoked_at IS NOT NULL THEN 'REVOGADO'
           WHEN i.expires_at <= now() THEN 'EXPIRADO'
           ELSE 'PENDENTE'
         END
    FROM public.user_invitations i
    JOIN public.tenants t ON t.id = i.tenant_id
   WHERE i.token_hash = p_token_hash AND t.status = 'ATIVO'
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION auth_invitation_by_token(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION auth_invitation_by_token(text) TO taxon_app;