CREATE TABLE "permissions" (
	"code" text PRIMARY KEY NOT NULL,
	"audience" text NOT NULL,
	"description" text NOT NULL,
	"requires_mfa" boolean NOT NULL,
	"requires_credential" boolean NOT NULL,
	CONSTRAINT "permissions_audience_ck" CHECK ("permissions"."audience" IN ('LAB', 'CLINIC'))
);
--> statement-breakpoint
CREATE TABLE "platform_admins" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_admins_level_ck" CHECK ("platform_admins"."level" IN ('SUPPORT', 'ADMIN'))
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"legal_name" text NOT NULL,
	"trade_name" text NOT NULL,
	"cnpj" text NOT NULL,
	"status" text DEFAULT 'ATIVO' NOT NULL,
	"timezone" text DEFAULT 'America/Sao_Paulo' NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"data_key_enc" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenants_cnpj_uq" UNIQUE("cnpj"),
	CONSTRAINT "tenants_status_ck" CHECK ("tenants"."status" IN ('ATIVO', 'INATIVO')),
	CONSTRAINT "tenants_cnpj_ck" CHECK ("tenants"."cnpj" ~ '^[0-9]{14}$')
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"tenant_id" uuid,
	"refresh_token_hash" text NOT NULL,
	"family_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"ip" "inet",
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_sessions_refresh_token_hash_uq" UNIQUE("refresh_token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" "citext" NOT NULL,
	"name" text NOT NULL,
	"password_hash" text,
	"mfa_secret_enc" "bytea",
	"mfa_enabled" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'ATIVO' NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_uq" UNIQUE("email"),
	CONSTRAINT "users_status_ck" CHECK ("users"."status" IN ('ATIVO', 'INATIVO'))
);
--> statement-breakpoint
CREATE TABLE "access_profile_permissions" (
	"tenant_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"permission_code" text NOT NULL,
	CONSTRAINT "access_profile_permissions_tenant_id_profile_id_permission_code_pk" PRIMARY KEY("tenant_id","profile_id","permission_code")
);
--> statement-breakpoint
ALTER TABLE "access_profile_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "access_profiles" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"name" text NOT NULL,
	"audience" text NOT NULL,
	"template_key" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_profiles_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "access_profiles_name_uq" UNIQUE("tenant_id","name"),
	CONSTRAINT "access_profiles_audience_ck" CHECK ("access_profiles"."audience" IN ('LAB', 'CLINIC'))
);
--> statement-breakpoint
ALTER TABLE "access_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "clinic_branches" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"clinic_id" uuid NOT NULL,
	"name" text NOT NULL,
	"cnpj" text,
	"address" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"phone" text,
	"email" text,
	"logo_file_id" uuid,
	"header_mode" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinic_branches_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "clinic_branches_clinic_uq" UNIQUE("tenant_id","clinic_id","id"),
	CONSTRAINT "clinic_branches_header_mode_ck" CHECK ("clinic_branches"."header_mode" IS NULL OR "clinic_branches"."header_mode" IN ('LAB_DEFAULT', 'CO_BRANDED', 'CLINIC_TOP'))
);
--> statement-breakpoint
ALTER TABLE "clinic_branches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "clinics" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"legal_name" text NOT NULL,
	"trade_name" text NOT NULL,
	"cnpj" text,
	"billing_mode" text DEFAULT 'CONSOLIDATED' NOT NULL,
	"default_header_mode" text DEFAULT 'LAB_DEFAULT' NOT NULL,
	"logo_file_id" uuid,
	"price_table_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinics_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "clinics_billing_mode_ck" CHECK ("clinics"."billing_mode" IN ('CONSOLIDATED', 'BY_BRANCH')),
	CONSTRAINT "clinics_header_mode_ck" CHECK ("clinics"."default_header_mode" IN ('LAB_DEFAULT', 'CO_BRANDED', 'CLINIC_TOP'))
);
--> statement-breakpoint
ALTER TABLE "clinics" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "files" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"sha256" char(64) NOT NULL,
	"mime" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"purpose" text NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "files_object_key_uq" UNIQUE("tenant_id","object_key"),
	CONSTRAINT "files_sha256_ck" CHECK ("files"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "files_size_ck" CHECK ("files"."size_bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lab_units" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"cnpj" text,
	"crmv_registration" text,
	"address" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"phone" text,
	"logo_file_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lab_units_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "lab_units_code_uq" UNIQUE("tenant_id","code")
);
--> statement-breakpoint
ALTER TABLE "lab_units" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "membership_profiles" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"scope_type" text NOT NULL,
	"lab_unit_id" uuid,
	"clinic_id" uuid,
	"clinic_branch_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_profiles_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "membership_profiles_scope_type_ck" CHECK ("membership_profiles"."scope_type" IN ('TENANT', 'LAB_UNIT', 'CLINIC', 'CLINIC_BRANCH')),
	CONSTRAINT "membership_profiles_scope_ck" CHECK (("membership_profiles"."scope_type" = 'TENANT'        AND "membership_profiles"."lab_unit_id" IS NULL     AND "membership_profiles"."clinic_id" IS NULL     AND "membership_profiles"."clinic_branch_id" IS NULL)
       OR ("membership_profiles"."scope_type" = 'LAB_UNIT'      AND "membership_profiles"."lab_unit_id" IS NOT NULL AND "membership_profiles"."clinic_id" IS NULL     AND "membership_profiles"."clinic_branch_id" IS NULL)
       OR ("membership_profiles"."scope_type" = 'CLINIC'        AND "membership_profiles"."lab_unit_id" IS NULL     AND "membership_profiles"."clinic_id" IS NOT NULL AND "membership_profiles"."clinic_branch_id" IS NULL)
       OR ("membership_profiles"."scope_type" = 'CLINIC_BRANCH' AND "membership_profiles"."lab_unit_id" IS NULL     AND "membership_profiles"."clinic_id" IS NULL     AND "membership_profiles"."clinic_branch_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "membership_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "memberships" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"member_type" text NOT NULL,
	"status" text DEFAULT 'ATIVO' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "memberships_user_uq" UNIQUE("tenant_id","user_id"),
	CONSTRAINT "memberships_member_type_ck" CHECK ("memberships"."member_type" IN ('LAB', 'CLINIC')),
	CONSTRAINT "memberships_status_ck" CHECK ("memberships"."status" IN ('ATIVO', 'INATIVO'))
);
--> statement-breakpoint
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "professional_credentials" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"council" text DEFAULT 'CRMV' NOT NULL,
	"uf" char(2) NOT NULL,
	"number" text NOT NULL,
	"title" text,
	"status" text DEFAULT 'PENDENTE' NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"valid_until" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "professional_credentials_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "professional_credentials_number_uq" UNIQUE("tenant_id","council","uf","number"),
	CONSTRAINT "professional_credentials_uf_ck" CHECK ("professional_credentials"."uf" ~ '^[A-Z]{2}$'),
	CONSTRAINT "professional_credentials_status_ck" CHECK ("professional_credentials"."status" IN ('PENDENTE', 'VERIFICADA', 'SUSPENSA', 'EXPIRADA')),
	CONSTRAINT "professional_credentials_verified_ck" CHECK ("professional_credentials"."status" <> 'VERIFICADA' OR ("professional_credentials"."verified_by" IS NOT NULL AND "professional_credentials"."verified_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "professional_credentials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support_access_grants" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"granted_by" uuid NOT NULL,
	"platform_admin_user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_access_grants_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "support_access_grants_period_ck" CHECK ("support_access_grants"."expires_at" > "support_access_grants"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "support_access_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tenant_counters" (
	"tenant_id" uuid NOT NULL,
	"key" text NOT NULL,
	"value" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "tenant_counters_tenant_id_key_pk" PRIMARY KEY("tenant_id","key")
);
--> statement-breakpoint
ALTER TABLE "tenant_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "analytes" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"unit" text,
	"result_type" text NOT NULL,
	"decimals" smallint DEFAULT 2 NOT NULL,
	"methodology" text,
	"qualitative_options" jsonb,
	"formula" text,
	"is_notifiable" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analytes_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "analytes_code_uq" UNIQUE("tenant_id","code"),
	CONSTRAINT "analytes_result_type_ck" CHECK ("analytes"."result_type" IN ('NUMERIC', 'QUALITATIVE', 'TEXT', 'CALCULATED')),
	CONSTRAINT "analytes_decimals_ck" CHECK ("analytes"."decimals" BETWEEN 0 AND 6),
	CONSTRAINT "analytes_formula_ck" CHECK (("analytes"."result_type" = 'CALCULATED') = ("analytes"."formula" IS NOT NULL)),
	CONSTRAINT "analytes_qualitative_options_ck" CHECK ("analytes"."result_type" <> 'QUALITATIVE' OR CASE WHEN jsonb_typeof("analytes"."qualitative_options") = 'array' THEN jsonb_array_length("analytes"."qualitative_options") > 0 ELSE false END)
);
--> statement-breakpoint
ALTER TABLE "analytes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exam_analytes" (
	"tenant_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"analyte_id" uuid NOT NULL,
	"display_order" integer NOT NULL,
	"section" text,
	CONSTRAINT "exam_analytes_tenant_id_exam_id_analyte_id_pk" PRIMARY KEY("tenant_id","exam_id","analyte_id")
);
--> statement-breakpoint
ALTER TABLE "exam_analytes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exams" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"sample_type_id" uuid NOT NULL,
	"turnaround_hours" integer NOT NULL,
	"urgent_factor" numeric(4, 2) DEFAULT '1' NOT NULL,
	"is_notifiable" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exams_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "exams_code_uq" UNIQUE("tenant_id","code"),
	CONSTRAINT "exams_turnaround_ck" CHECK ("exams"."turnaround_hours" > 0),
	CONSTRAINT "exams_urgent_factor_ck" CHECK ("exams"."urgent_factor" >= 1)
);
--> statement-breakpoint
ALTER TABLE "exams" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "price_table_items" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"price_table_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"valid_from" timestamp with time zone DEFAULT now() NOT NULL,
	"valid_to" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_table_items_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "price_table_items_price_ck" CHECK ("price_table_items"."price" >= 0),
	CONSTRAINT "price_table_items_validity_ck" CHECK ("price_table_items"."valid_to" IS NULL OR "price_table_items"."valid_to" > "price_table_items"."valid_from")
);
--> statement-breakpoint
ALTER TABLE "price_table_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "price_tables" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_tables_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "price_tables" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reference_ranges" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"analyte_id" uuid NOT NULL,
	"species_id" uuid NOT NULL,
	"sex" text NOT NULL,
	"min_age_months" integer,
	"max_age_months" integer,
	"optimal_min" numeric,
	"optimal_max" numeric,
	"critical_min" numeric,
	"critical_max" numeric,
	"reference_text" text,
	"valid_from" timestamp with time zone DEFAULT now() NOT NULL,
	"valid_to" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_ranges_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "reference_ranges_sex_ck" CHECK ("reference_ranges"."sex" IN ('M', 'F', 'ANY')),
	CONSTRAINT "reference_ranges_min_age_ck" CHECK ("reference_ranges"."min_age_months" IS NULL OR "reference_ranges"."min_age_months" >= 0),
	CONSTRAINT "reference_ranges_age_order_ck" CHECK ("reference_ranges"."min_age_months" IS NULL OR "reference_ranges"."max_age_months" IS NULL OR "reference_ranges"."min_age_months" < "reference_ranges"."max_age_months"),
	CONSTRAINT "reference_ranges_limits_order_ck" CHECK (("reference_ranges"."critical_min" IS NULL OR "reference_ranges"."optimal_min" IS NULL OR "reference_ranges"."critical_min" <= "reference_ranges"."optimal_min")
      AND ("reference_ranges"."optimal_min" IS NULL OR "reference_ranges"."optimal_max" IS NULL OR "reference_ranges"."optimal_min" <= "reference_ranges"."optimal_max")
      AND ("reference_ranges"."optimal_max" IS NULL OR "reference_ranges"."critical_max" IS NULL OR "reference_ranges"."optimal_max" <= "reference_ranges"."critical_max")
      AND ("reference_ranges"."critical_min" IS NULL OR "reference_ranges"."critical_max" IS NULL OR "reference_ranges"."critical_min" < "reference_ranges"."critical_max")),
	CONSTRAINT "reference_ranges_validity_ck" CHECK ("reference_ranges"."valid_to" IS NULL OR "reference_ranges"."valid_to" > "reference_ranges"."valid_from")
);
--> statement-breakpoint
ALTER TABLE "reference_ranges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sample_types" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"name" text NOT NULL,
	"container" text,
	"instructions" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sample_types_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "sample_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "species" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"common_name" text NOT NULL,
	"scientific_name" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "species_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "species" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "patients" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"clinic_id" uuid NOT NULL,
	"tutor_id" uuid,
	"name" text NOT NULL,
	"species_id" uuid NOT NULL,
	"breed" text,
	"sex" text NOT NULL,
	"neutered" boolean,
	"birth_date" date,
	"birth_date_is_estimated" boolean DEFAULT false NOT NULL,
	"microchip" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patients_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "patients_clinic_uq" UNIQUE("tenant_id","clinic_id","id"),
	CONSTRAINT "patients_sex_ck" CHECK ("patients"."sex" IN ('M', 'F', 'UNKNOWN'))
);
--> statement-breakpoint
ALTER TABLE "patients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tutors" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"clinic_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone_enc" "bytea",
	"email_enc" "bytea",
	"dek_enc" "bytea",
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutors_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "tutors_clinic_uq" UNIQUE("tenant_id","clinic_id","id")
);
--> statement-breakpoint
ALTER TABLE "tutors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "critical_communications" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"result_id" uuid NOT NULL,
	"communicated_to" text NOT NULL,
	"channel" text NOT NULL,
	"communicated_at" timestamp with time zone NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "critical_communications_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "critical_communications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exam_order_items" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"status" text DEFAULT 'PENDENTE' NOT NULL,
	"exam_name_snapshot" text NOT NULL,
	"unit_price_snapshot" numeric(12, 2) NOT NULL,
	"price_table_item_id" uuid,
	"due_at" timestamp with time zone,
	"submitted_by" uuid,
	"submitted_at" timestamp with time zone,
	"released_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exam_order_items_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "exam_order_items_status_ck" CHECK ("exam_order_items"."status" IN ('PENDENTE', 'EM_ANALISE', 'AGUARDANDO_RECOLETA', 'AGUARDANDO_LIBERACAO', 'LIBERADO', 'CANCELADO')),
	CONSTRAINT "exam_order_items_price_ck" CHECK ("exam_order_items"."unit_price_snapshot" >= 0),
	CONSTRAINT "exam_order_items_cancel_reason_ck" CHECK ("exam_order_items"."status" <> 'CANCELADO' OR length(trim(coalesce("exam_order_items"."cancel_reason", ''))) > 0)
);
--> statement-breakpoint
ALTER TABLE "exam_order_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exam_orders" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_number" bigint NOT NULL,
	"clinic_id" uuid NOT NULL,
	"clinic_branch_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"requesting_vet_user_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"origin_lab_unit_id" uuid NOT NULL,
	"processing_lab_unit_id" uuid NOT NULL,
	"status" text DEFAULT 'SOLICITADO' NOT NULL,
	"priority" text DEFAULT 'ROTINA' NOT NULL,
	"clinical_history" text,
	"header_mode_override" text,
	"requisition_token" text NOT NULL,
	"validated_by" uuid,
	"validated_at" timestamp with time zone,
	"cancel_reason" text,
	"cancelled_by" uuid,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exam_orders_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "exam_orders_requisition_token_uq" UNIQUE("requisition_token"),
	CONSTRAINT "exam_orders_number_uq" UNIQUE("tenant_id","order_number"),
	CONSTRAINT "exam_orders_status_ck" CHECK ("exam_orders"."status" IN ('SOLICITADO', 'AGUARDANDO_COLETA', 'EM_ANALISE', 'CONCLUIDO', 'CANCELADO')),
	CONSTRAINT "exam_orders_priority_ck" CHECK ("exam_orders"."priority" IN ('ROTINA', 'URGENTE')),
	CONSTRAINT "exam_orders_header_mode_ck" CHECK ("exam_orders"."header_mode_override" IS NULL OR "exam_orders"."header_mode_override" IN ('LAB_DEFAULT', 'CO_BRANDED', 'CLINIC_TOP')),
	CONSTRAINT "exam_orders_cancel_reason_ck" CHECK ("exam_orders"."status" <> 'CANCELADO' OR length(trim(coalesce("exam_orders"."cancel_reason", ''))) > 0)
);
--> statement-breakpoint
ALTER TABLE "exam_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exam_results" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"analyte_id" uuid NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"value_raw" text NOT NULL,
	"value_numeric" numeric,
	"value_option" text,
	"value_text" text,
	"range_status" text NOT NULL,
	"reference_range_id" uuid,
	"unit_snapshot" text,
	"methodology_snapshot" text,
	"optimal_min_snapshot" numeric,
	"optimal_max_snapshot" numeric,
	"critical_min_snapshot" numeric,
	"critical_max_snapshot" numeric,
	"reference_text_snapshot" text,
	"patient_age_months_snapshot" integer,
	"patient_sex_snapshot" text,
	"species_snapshot" text NOT NULL,
	"entered_by" uuid NOT NULL,
	"entered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_locked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exam_results_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "exam_results_revision_uq" UNIQUE("tenant_id","order_item_id","analyte_id","revision"),
	CONSTRAINT "exam_results_revision_ck" CHECK ("exam_results"."revision" >= 1),
	CONSTRAINT "exam_results_range_status_ck" CHECK ("exam_results"."range_status" IN ('OK', 'ABAIXO', 'ACIMA', 'CRITICO_BAIXO', 'CRITICO_ALTO', 'ALTERADO', 'SEM_REFERENCIA', 'NAO_APLICAVEL')),
	CONSTRAINT "exam_results_patient_sex_ck" CHECK ("exam_results"."patient_sex_snapshot" IS NULL OR "exam_results"."patient_sex_snapshot" IN ('M', 'F', 'UNKNOWN'))
);
--> statement-breakpoint
ALTER TABLE "exam_results" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notifiable_disease_reports" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"reported_at" timestamp with time zone NOT NULL,
	"channel" text NOT NULL,
	"protocol" text,
	"notes" text,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifiable_disease_reports_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "notifiable_disease_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sample_custody_events" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"sample_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"from_unit_id" uuid,
	"to_unit_id" uuid,
	"actor_user_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notes" text,
	CONSTRAINT "sample_custody_events_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "sample_custody_events_type_ck" CHECK ("sample_custody_events"."event_type" IN ('RECEBIDA', 'ENVIADA', 'RECEBIDA_NA_UNIDADE', 'ALIQUOTADA', 'REJEITADA', 'DESCARTADA'))
);
--> statement-breakpoint
ALTER TABLE "sample_custody_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sample_order_items" (
	"tenant_id" uuid NOT NULL,
	"sample_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	CONSTRAINT "sample_order_items_tenant_id_sample_id_order_item_id_pk" PRIMARY KEY("tenant_id","sample_id","order_item_id")
);
--> statement-breakpoint
ALTER TABLE "sample_order_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "samples" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"sample_type_id" uuid NOT NULL,
	"sample_code" text NOT NULL,
	"qr_payload" text NOT NULL,
	"collected_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"received_by" uuid NOT NULL,
	"current_lab_unit_id" uuid NOT NULL,
	"status" text DEFAULT 'RECEBIDA' NOT NULL,
	"rejection_reason_code" text,
	"rejection_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "samples_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "samples_qr_payload_uq" UNIQUE("qr_payload"),
	CONSTRAINT "samples_code_uq" UNIQUE("tenant_id","sample_code"),
	CONSTRAINT "samples_status_ck" CHECK ("samples"."status" IN ('RECEBIDA', 'EM_TRANSITO', 'EM_PROCESSAMENTO', 'REJEITADA', 'DESCARTADA')),
	CONSTRAINT "samples_rejection_reason_ck" CHECK ("samples"."rejection_reason_code" IS NULL OR "samples"."rejection_reason_code" IN ('HEMOLISE', 'LIPEMIA', 'VOLUME_INSUFICIENTE', 'TUBO_INADEQUADO', 'IDENTIFICACAO_ILEGIVEL', 'TEMPO_EXCEDIDO', 'OUTRO')),
	CONSTRAINT "samples_rejected_has_reason_ck" CHECK ("samples"."status" <> 'REJEITADA' OR "samples"."rejection_reason_code" IS NOT NULL),
	CONSTRAINT "samples_collected_before_received_ck" CHECK ("samples"."collected_at" <= "samples"."received_at")
);
--> statement-breakpoint
ALTER TABLE "samples" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lab_report_artifacts" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"report_id" uuid NOT NULL,
	"pdf_file_id" uuid NOT NULL,
	"pdf_sha256" char(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lab_report_artifacts_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "lab_report_artifacts_report_uq" UNIQUE("tenant_id","report_id"),
	CONSTRAINT "lab_report_artifacts_sha256_ck" CHECK ("lab_report_artifacts"."pdf_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "lab_report_artifacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lab_reports" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"result_revision" integer NOT NULL,
	"report_snapshot" jsonb NOT NULL,
	"header_snapshot" jsonb NOT NULL,
	"signer_user_id" uuid NOT NULL,
	"signer_credential_snapshot" jsonb NOT NULL,
	"signed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"signature_method" text NOT NULL,
	"signature_manifest" jsonb NOT NULL,
	"signature_value" text NOT NULL,
	"snapshot_sha256" char(64) NOT NULL,
	"verification_code" text NOT NULL,
	"independent_review" boolean NOT NULL,
	"amendment_reason" text,
	"supersedes_report_id" uuid,
	"nullified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lab_reports_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "lab_reports_verification_code_uq" UNIQUE("verification_code"),
	CONSTRAINT "lab_reports_version_uq" UNIQUE("tenant_id","order_item_id","version_number"),
	CONSTRAINT "lab_reports_version_ck" CHECK ("lab_reports"."version_number" >= 1),
	CONSTRAINT "lab_reports_signature_method_ck" CHECK ("lab_reports"."signature_method" IN ('ADVANCED_PLATFORM', 'ICP_BRASIL_PADES')),
	CONSTRAINT "lab_reports_sha256_ck" CHECK ("lab_reports"."snapshot_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "lab_reports_amendment_ck" CHECK (("lab_reports"."version_number" = 1) = ("lab_reports"."amendment_reason" IS NULL)
      AND ("lab_reports"."version_number" = 1) = ("lab_reports"."supersedes_report_id" IS NULL)),
	CONSTRAINT "lab_reports_amendment_length_ck" CHECK ("lab_reports"."amendment_reason" IS NULL OR length(trim("lab_reports"."amendment_reason")) >= 15)
);
--> statement-breakpoint
ALTER TABLE "lab_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contact_consents" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"contact_type" text NOT NULL,
	"contact_value_hash" char(64) NOT NULL,
	"channel" text NOT NULL,
	"action" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" uuid,
	CONSTRAINT "contact_consents_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "contact_consents_channel_ck" CHECK ("contact_consents"."channel" IN ('IN_APP', 'EMAIL', 'WHATSAPP')),
	CONSTRAINT "contact_consents_action_ck" CHECK ("contact_consents"."action" IN ('GRANTED', 'REVOKED')),
	CONSTRAINT "contact_consents_hash_ck" CHECK ("contact_consents"."contact_value_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "contact_consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "domain_events" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"type" text NOT NULL,
	"aggregate" text NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dispatched_at" timestamp with time zone,
	CONSTRAINT "domain_events_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "domain_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "in_app_notifications" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"link" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "in_app_notifications_tenant_id_id_pk" PRIMARY KEY("tenant_id","id")
);
--> statement-breakpoint
ALTER TABLE "in_app_notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notification_logs" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"recipient_ref" text NOT NULL,
	"template" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"provider_message_id" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_logs_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "notification_logs_idempotency_uq" UNIQUE("tenant_id","event_id","channel","recipient_ref"),
	CONSTRAINT "notification_logs_channel_ck" CHECK ("notification_logs"."channel" IN ('IN_APP', 'EMAIL', 'WHATSAPP')),
	CONSTRAINT "notification_logs_status_ck" CHECK ("notification_logs"."status" IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED')),
	CONSTRAINT "notification_logs_attempts_ck" CHECK ("notification_logs"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "notification_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notification_settings" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"scope_type" text NOT NULL,
	"scope_id" uuid,
	"event_type" text NOT NULL,
	"channels" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_settings_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "notification_settings_scope_type_ck" CHECK ("notification_settings"."scope_type" IN ('TENANT', 'CLINIC', 'CLINIC_BRANCH', 'USER')),
	CONSTRAINT "notification_settings_scope_id_ck" CHECK (("notification_settings"."scope_type" = 'TENANT') = ("notification_settings"."scope_id" IS NULL)),
	CONSTRAINT "notification_settings_channels_ck" CHECK ("notification_settings"."channels" <@ ARRAY['IN_APP', 'EMAIL', 'WHATSAPP']::text[])
);
--> statement-breakpoint
ALTER TABLE "notification_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "billing_adjustments" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"clinic_id" uuid NOT NULL,
	"clinic_branch_id" uuid,
	"exam_order_item_id" uuid,
	"amount" numeric(12, 2) NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid NOT NULL,
	"applied_batch_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_adjustments_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "billing_adjustments_amount_ck" CHECK ("billing_adjustments"."amount" <> 0),
	CONSTRAINT "billing_adjustments_reason_ck" CHECK (length(trim("billing_adjustments"."reason")) > 0)
);
--> statement-breakpoint
ALTER TABLE "billing_adjustments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "billing_batch_items" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"exam_order_item_id" uuid NOT NULL,
	"amount_snapshot" numeric(12, 2) NOT NULL,
	"description_snapshot" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_batch_items_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "billing_batch_items_one_batch_per_item" UNIQUE("tenant_id","exam_order_item_id")
);
--> statement-breakpoint
ALTER TABLE "billing_batch_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "billing_batches" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"batch_number" bigint NOT NULL,
	"clinic_id" uuid NOT NULL,
	"clinic_branch_id" uuid,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"billed_party_snapshot" jsonb,
	"subtotal" numeric(12, 2) DEFAULT '0' NOT NULL,
	"adjustments_total" numeric(12, 2) DEFAULT '0' NOT NULL,
	"total" numeric(12, 2) DEFAULT '0' NOT NULL,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_batches_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "billing_batches_number_uq" UNIQUE("tenant_id","batch_number"),
	CONSTRAINT "billing_batches_status_ck" CHECK ("billing_batches"."status" IN ('DRAFT', 'CLOSED', 'VOID')),
	CONSTRAINT "billing_batches_period_ck" CHECK ("billing_batches"."period_end" >= "billing_batches"."period_start"),
	CONSTRAINT "billing_batches_closed_ck" CHECK ("billing_batches"."status" <> 'CLOSED' OR ("billing_batches"."closed_by" IS NOT NULL AND "billing_batches"."closed_at" IS NOT NULL AND "billing_batches"."billed_party_snapshot" IS NOT NULL)),
	CONSTRAINT "billing_batches_void_ck" CHECK ("billing_batches"."status" <> 'VOID' OR length(trim(coalesce("billing_batches"."void_reason", ''))) > 0)
);
--> statement-breakpoint
ALTER TABLE "billing_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "access_logs" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"actor_user_id" uuid,
	"resource_type" text NOT NULL,
	"resource_id" uuid NOT NULL,
	"action" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip" "inet",
	CONSTRAINT "access_logs_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "access_logs_action_ck" CHECK ("access_logs"."action" IN ('VIEW', 'DOWNLOAD', 'VERIFY_PUBLIC'))
);
--> statement-breakpoint
ALTER TABLE "access_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"tenant_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"entity_name" text NOT NULL,
	"entity_id" uuid,
	"action" text NOT NULL,
	"actor_user_id" uuid,
	"actor_membership_id" uuid,
	"permission_used" text,
	"granting_profiles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"scope_used" jsonb,
	"credential_snapshot" jsonb,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text,
	"old_data" jsonb,
	"new_data" jsonb,
	"request_id" text,
	"ip" "inet",
	"user_agent" text,
	"prev_hash" char(64) NOT NULL,
	"row_hash" char(64) NOT NULL,
	CONSTRAINT "audit_logs_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "audit_logs_seq_uq" UNIQUE("tenant_id","seq")
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_profile_permissions" ADD CONSTRAINT "access_profile_permissions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_profile_permissions" ADD CONSTRAINT "access_profile_permissions_permission_code_permissions_code_fk" FOREIGN KEY ("permission_code") REFERENCES "public"."permissions"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_profile_permissions" ADD CONSTRAINT "access_profile_permissions_profile_fk" FOREIGN KEY ("tenant_id","profile_id") REFERENCES "public"."access_profiles"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_profiles" ADD CONSTRAINT "access_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_branches" ADD CONSTRAINT "clinic_branches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_branches" ADD CONSTRAINT "clinic_branches_clinic_fk" FOREIGN KEY ("tenant_id","clinic_id") REFERENCES "public"."clinics"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_branches" ADD CONSTRAINT "clinic_branches_logo_fk" FOREIGN KEY ("tenant_id","logo_file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_logo_fk" FOREIGN KEY ("tenant_id","logo_file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_price_table_fk" FOREIGN KEY ("tenant_id","price_table_id") REFERENCES "public"."price_tables"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_units" ADD CONSTRAINT "lab_units_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_units" ADD CONSTRAINT "lab_units_logo_fk" FOREIGN KEY ("tenant_id","logo_file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_profiles" ADD CONSTRAINT "membership_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_profiles" ADD CONSTRAINT "membership_profiles_membership_fk" FOREIGN KEY ("tenant_id","membership_id") REFERENCES "public"."memberships"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_profiles" ADD CONSTRAINT "membership_profiles_profile_fk" FOREIGN KEY ("tenant_id","profile_id") REFERENCES "public"."access_profiles"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_profiles" ADD CONSTRAINT "membership_profiles_lab_unit_fk" FOREIGN KEY ("tenant_id","lab_unit_id") REFERENCES "public"."lab_units"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_profiles" ADD CONSTRAINT "membership_profiles_clinic_fk" FOREIGN KEY ("tenant_id","clinic_id") REFERENCES "public"."clinics"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_profiles" ADD CONSTRAINT "membership_profiles_branch_fk" FOREIGN KEY ("tenant_id","clinic_branch_id") REFERENCES "public"."clinic_branches"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_credentials" ADD CONSTRAINT "professional_credentials_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_credentials" ADD CONSTRAINT "professional_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_credentials" ADD CONSTRAINT "professional_credentials_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_access_grants" ADD CONSTRAINT "support_access_grants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_access_grants" ADD CONSTRAINT "support_access_grants_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_access_grants" ADD CONSTRAINT "support_access_grants_platform_admin_user_id_users_id_fk" FOREIGN KEY ("platform_admin_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_counters" ADD CONSTRAINT "tenant_counters_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytes" ADD CONSTRAINT "analytes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_analytes" ADD CONSTRAINT "exam_analytes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_analytes" ADD CONSTRAINT "exam_analytes_exam_fk" FOREIGN KEY ("tenant_id","exam_id") REFERENCES "public"."exams"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_analytes" ADD CONSTRAINT "exam_analytes_analyte_fk" FOREIGN KEY ("tenant_id","analyte_id") REFERENCES "public"."analytes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_sample_type_fk" FOREIGN KEY ("tenant_id","sample_type_id") REFERENCES "public"."sample_types"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_table_items" ADD CONSTRAINT "price_table_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_table_items" ADD CONSTRAINT "price_table_items_table_fk" FOREIGN KEY ("tenant_id","price_table_id") REFERENCES "public"."price_tables"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_table_items" ADD CONSTRAINT "price_table_items_exam_fk" FOREIGN KEY ("tenant_id","exam_id") REFERENCES "public"."exams"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_tables" ADD CONSTRAINT "price_tables_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_ranges" ADD CONSTRAINT "reference_ranges_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_ranges" ADD CONSTRAINT "reference_ranges_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_ranges" ADD CONSTRAINT "reference_ranges_analyte_fk" FOREIGN KEY ("tenant_id","analyte_id") REFERENCES "public"."analytes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_ranges" ADD CONSTRAINT "reference_ranges_species_fk" FOREIGN KEY ("tenant_id","species_id") REFERENCES "public"."species"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_types" ADD CONSTRAINT "sample_types_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "species" ADD CONSTRAINT "species_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_clinic_fk" FOREIGN KEY ("tenant_id","clinic_id") REFERENCES "public"."clinics"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_tutor_fk" FOREIGN KEY ("tenant_id","clinic_id","tutor_id") REFERENCES "public"."tutors"("tenant_id","clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_species_fk" FOREIGN KEY ("tenant_id","species_id") REFERENCES "public"."species"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutors" ADD CONSTRAINT "tutors_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutors" ADD CONSTRAINT "tutors_clinic_fk" FOREIGN KEY ("tenant_id","clinic_id") REFERENCES "public"."clinics"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "critical_communications" ADD CONSTRAINT "critical_communications_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "critical_communications" ADD CONSTRAINT "critical_communications_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "critical_communications" ADD CONSTRAINT "critical_communications_item_fk" FOREIGN KEY ("tenant_id","order_item_id") REFERENCES "public"."exam_order_items"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "critical_communications" ADD CONSTRAINT "critical_communications_result_fk" FOREIGN KEY ("tenant_id","result_id") REFERENCES "public"."exam_results"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_order_items" ADD CONSTRAINT "exam_order_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_order_items" ADD CONSTRAINT "exam_order_items_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_order_items" ADD CONSTRAINT "exam_order_items_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."exam_orders"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_order_items" ADD CONSTRAINT "exam_order_items_exam_fk" FOREIGN KEY ("tenant_id","exam_id") REFERENCES "public"."exams"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_order_items" ADD CONSTRAINT "exam_order_items_price_fk" FOREIGN KEY ("tenant_id","price_table_item_id") REFERENCES "public"."price_table_items"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_requesting_vet_user_id_users_id_fk" FOREIGN KEY ("requesting_vet_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_validated_by_users_id_fk" FOREIGN KEY ("validated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_branch_fk" FOREIGN KEY ("tenant_id","clinic_id","clinic_branch_id") REFERENCES "public"."clinic_branches"("tenant_id","clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_patient_fk" FOREIGN KEY ("tenant_id","clinic_id","patient_id") REFERENCES "public"."patients"("tenant_id","clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_origin_unit_fk" FOREIGN KEY ("tenant_id","origin_lab_unit_id") REFERENCES "public"."lab_units"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_orders" ADD CONSTRAINT "exam_orders_processing_unit_fk" FOREIGN KEY ("tenant_id","processing_lab_unit_id") REFERENCES "public"."lab_units"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_results" ADD CONSTRAINT "exam_results_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_results" ADD CONSTRAINT "exam_results_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_results" ADD CONSTRAINT "exam_results_item_fk" FOREIGN KEY ("tenant_id","order_item_id") REFERENCES "public"."exam_order_items"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_results" ADD CONSTRAINT "exam_results_analyte_fk" FOREIGN KEY ("tenant_id","analyte_id") REFERENCES "public"."analytes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_results" ADD CONSTRAINT "exam_results_range_fk" FOREIGN KEY ("tenant_id","reference_range_id") REFERENCES "public"."reference_ranges"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifiable_disease_reports" ADD CONSTRAINT "notifiable_disease_reports_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifiable_disease_reports" ADD CONSTRAINT "notifiable_disease_reports_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifiable_disease_reports" ADD CONSTRAINT "notifiable_disease_reports_item_fk" FOREIGN KEY ("tenant_id","order_item_id") REFERENCES "public"."exam_order_items"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_custody_events" ADD CONSTRAINT "sample_custody_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_custody_events" ADD CONSTRAINT "sample_custody_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_custody_events" ADD CONSTRAINT "sample_custody_events_sample_fk" FOREIGN KEY ("tenant_id","sample_id") REFERENCES "public"."samples"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_custody_events" ADD CONSTRAINT "sample_custody_events_from_fk" FOREIGN KEY ("tenant_id","from_unit_id") REFERENCES "public"."lab_units"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_custody_events" ADD CONSTRAINT "sample_custody_events_to_fk" FOREIGN KEY ("tenant_id","to_unit_id") REFERENCES "public"."lab_units"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_order_items" ADD CONSTRAINT "sample_order_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_order_items" ADD CONSTRAINT "sample_order_items_sample_fk" FOREIGN KEY ("tenant_id","sample_id") REFERENCES "public"."samples"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample_order_items" ADD CONSTRAINT "sample_order_items_item_fk" FOREIGN KEY ("tenant_id","order_item_id") REFERENCES "public"."exam_order_items"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "samples" ADD CONSTRAINT "samples_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "samples" ADD CONSTRAINT "samples_received_by_users_id_fk" FOREIGN KEY ("received_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "samples" ADD CONSTRAINT "samples_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."exam_orders"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "samples" ADD CONSTRAINT "samples_sample_type_fk" FOREIGN KEY ("tenant_id","sample_type_id") REFERENCES "public"."sample_types"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "samples" ADD CONSTRAINT "samples_unit_fk" FOREIGN KEY ("tenant_id","current_lab_unit_id") REFERENCES "public"."lab_units"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_report_artifacts" ADD CONSTRAINT "lab_report_artifacts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_report_artifacts" ADD CONSTRAINT "lab_report_artifacts_report_fk" FOREIGN KEY ("tenant_id","report_id") REFERENCES "public"."lab_reports"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_report_artifacts" ADD CONSTRAINT "lab_report_artifacts_file_fk" FOREIGN KEY ("tenant_id","pdf_file_id") REFERENCES "public"."files"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_reports" ADD CONSTRAINT "lab_reports_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_reports" ADD CONSTRAINT "lab_reports_signer_user_id_users_id_fk" FOREIGN KEY ("signer_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_reports" ADD CONSTRAINT "lab_reports_item_fk" FOREIGN KEY ("tenant_id","order_item_id") REFERENCES "public"."exam_order_items"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_reports" ADD CONSTRAINT "lab_reports_supersedes_fk" FOREIGN KEY ("tenant_id","supersedes_report_id") REFERENCES "public"."lab_reports"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_consents" ADD CONSTRAINT "contact_consents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_consents" ADD CONSTRAINT "contact_consents_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_events" ADD CONSTRAINT "domain_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_event_fk" FOREIGN KEY ("tenant_id","event_id") REFERENCES "public"."domain_events"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_adjustments" ADD CONSTRAINT "billing_adjustments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_adjustments" ADD CONSTRAINT "billing_adjustments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_adjustments" ADD CONSTRAINT "billing_adjustments_clinic_fk" FOREIGN KEY ("tenant_id","clinic_id") REFERENCES "public"."clinics"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_adjustments" ADD CONSTRAINT "billing_adjustments_branch_fk" FOREIGN KEY ("tenant_id","clinic_id","clinic_branch_id") REFERENCES "public"."clinic_branches"("tenant_id","clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_adjustments" ADD CONSTRAINT "billing_adjustments_item_fk" FOREIGN KEY ("tenant_id","exam_order_item_id") REFERENCES "public"."exam_order_items"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_adjustments" ADD CONSTRAINT "billing_adjustments_batch_fk" FOREIGN KEY ("tenant_id","applied_batch_id") REFERENCES "public"."billing_batches"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_batch_items" ADD CONSTRAINT "billing_batch_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_batch_items" ADD CONSTRAINT "billing_batch_items_batch_fk" FOREIGN KEY ("tenant_id","batch_id") REFERENCES "public"."billing_batches"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_batch_items" ADD CONSTRAINT "billing_batch_items_item_fk" FOREIGN KEY ("tenant_id","exam_order_item_id") REFERENCES "public"."exam_order_items"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_batches" ADD CONSTRAINT "billing_batches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_batches" ADD CONSTRAINT "billing_batches_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_batches" ADD CONSTRAINT "billing_batches_clinic_fk" FOREIGN KEY ("tenant_id","clinic_id") REFERENCES "public"."clinics"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_batches" ADD CONSTRAINT "billing_batches_branch_fk" FOREIGN KEY ("tenant_id","clinic_id","clinic_branch_id") REFERENCES "public"."clinic_branches"("tenant_id","clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_membership_fk" FOREIGN KEY ("tenant_id","actor_membership_id") REFERENCES "public"."memberships"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "price_tables_one_default_per_tenant" ON "price_tables" USING btree ("tenant_id") WHERE "price_tables"."is_default";--> statement-breakpoint
CREATE UNIQUE INDEX "species_name_uq" ON "species" USING btree ("tenant_id",lower("common_name"));--> statement-breakpoint
CREATE INDEX "exam_order_items_queue_idx" ON "exam_order_items" USING btree ("tenant_id","status","due_at");--> statement-breakpoint
CREATE INDEX "exam_orders_queue_idx" ON "exam_orders" USING btree ("tenant_id","status","processing_lab_unit_id");--> statement-breakpoint
CREATE INDEX "domain_events_pending_idx" ON "domain_events" USING btree ("occurred_at") WHERE "domain_events"."dispatched_at" IS NULL;--> statement-breakpoint
CREATE INDEX "in_app_notifications_unread_idx" ON "in_app_notifications" USING btree ("tenant_id","user_id") WHERE "in_app_notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "access_profile_permissions" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "access_profiles" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "clinic_branches" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "clinics" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "files" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "lab_units" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "membership_profiles" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "memberships" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "professional_credentials" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "support_access_grants" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "tenant_counters" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "analytes" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "exam_analytes" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "exams" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "price_table_items" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "price_tables" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "reference_ranges" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "sample_types" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "species" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "patients" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "tutors" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "critical_communications" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "exam_order_items" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "exam_orders" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "exam_results" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "notifiable_disease_reports" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "sample_custody_events" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "sample_order_items" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "samples" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "lab_report_artifacts" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "lab_reports" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "contact_consents" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "domain_events" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "in_app_notifications" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "notification_logs" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "notification_settings" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "billing_adjustments" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "billing_batch_items" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "billing_batches" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "access_logs" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "audit_logs" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);