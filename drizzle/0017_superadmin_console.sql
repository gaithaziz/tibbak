CREATE TABLE "subscription_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clinic_id" uuid NOT NULL,
	"amount_fils" bigint NOT NULL,
	"method" text NOT NULL,
	"months" integer NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"note" text,
	"recorded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscription_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support_grants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clinic_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"reason" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "extra_practitioners" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "storage_limit_gb" integer;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_grants" ADD CONSTRAINT "support_grants_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_grants" ADD CONSTRAINT "support_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_payments_clinic_idx" ON "subscription_payments" USING btree ("clinic_id","created_at");--> statement-breakpoint
CREATE INDEX "support_grants_clinic_idx" ON "support_grants" USING btree ("clinic_id","expires_at");--> statement-breakpoint
CREATE POLICY "branches_platform_read" ON "branches" AS PERMISSIVE FOR SELECT TO "platform_admin" USING (true);--> statement-breakpoint
CREATE POLICY "branches_platform_insert" ON "branches" AS PERMISSIVE FOR INSERT TO "platform_admin" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "clinics_platform" ON "clinics" AS PERMISSIVE FOR ALL TO "platform_admin" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "members_platform_read" ON "members" AS PERMISSIVE FOR SELECT TO "platform_admin" USING (true);--> statement-breakpoint
CREATE POLICY "members_platform_insert" ON "members" AS PERMISSIVE FOR INSERT TO "platform_admin" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "patients_platform_count" ON "patients" AS PERMISSIVE FOR SELECT TO "platform_admin" USING (true);--> statement-breakpoint
CREATE POLICY "files_platform_storage" ON "files" AS PERMISSIVE FOR SELECT TO "platform_admin" USING (true);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "subscription_payments" AS PERMISSIVE FOR ALL TO "app_user" USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid) WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "subscription_payments_platform_read" ON "subscription_payments" AS PERMISSIVE FOR SELECT TO "platform_admin" USING (true);--> statement-breakpoint
CREATE POLICY "subscription_payments_platform_insert" ON "subscription_payments" AS PERMISSIVE FOR INSERT TO "platform_admin" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "support_grants" AS PERMISSIVE FOR ALL TO "app_user" USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid) WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "support_grants_platform_read" ON "support_grants" AS PERMISSIVE FOR SELECT TO "platform_admin" USING (true);--> statement-breakpoint
CREATE POLICY "support_grants_platform_insert" ON "support_grants" AS PERMISSIVE FOR INSERT TO "platform_admin" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "support_grants_platform_end" ON "support_grants" AS PERMISSIVE FOR UPDATE TO "platform_admin" USING (true) WITH CHECK (true);