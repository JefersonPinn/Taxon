ALTER TABLE "exam_analytes" ADD COLUMN "is_required" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_order_items" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "exam_order_items" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exam_results" ADD COLUMN "patient_age_is_estimated_snapshot" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "exam_order_items" ADD CONSTRAINT "exam_order_items_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;