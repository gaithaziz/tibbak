-- Teeth are written freely since 2026-12-03: an FDI number becomes its text ("16"), so old records read the same.
CREATE TABLE "dental_conditions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clinic_id" uuid NOT NULL,
	"preset" text,
	"name" text,
	"colour" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dental_conditions_preset_uq" UNIQUE("clinic_id","preset")
);
--> statement-breakpoint
ALTER TABLE "dental_conditions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dental_chart_entries" ALTER COLUMN "tooth" SET DATA TYPE text USING "tooth"::text;--> statement-breakpoint
ALTER TABLE "files" ALTER COLUMN "tooth" SET DATA TYPE text USING "tooth"::text;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "tooth" SET DATA TYPE text USING "tooth"::text;--> statement-breakpoint
ALTER TABLE "dental_chart_entries" ADD COLUMN "condition_label" text;--> statement-breakpoint
ALTER TABLE "dental_chart_entries" ADD COLUMN "colour" text;--> statement-breakpoint
ALTER TABLE "dental_chart_entries" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "dental_conditions" ADD CONSTRAINT "dental_conditions_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dental_conditions_clinic_idx" ON "dental_conditions" USING btree ("clinic_id");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "dental_conditions" AS PERMISSIVE FOR ALL TO "app_user" USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid) WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);