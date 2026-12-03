CREATE TABLE "practitioner_shares" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clinic_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"service_id" uuid,
	"share_bp" integer NOT NULL,
	"effective_from" date NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "practitioner_shares_bp" CHECK ("practitioner_shares"."share_bp" >= 0 and "practitioner_shares"."share_bp" <= 10000)
);
--> statement-breakpoint
ALTER TABLE "practitioner_shares" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "practitioner_shares" ADD CONSTRAINT "practitioner_shares_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practitioner_shares" ADD CONSTRAINT "practitioner_shares_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practitioner_shares" ADD CONSTRAINT "practitioner_shares_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "practitioner_shares_clinic_idx" ON "practitioner_shares" USING btree ("clinic_id","member_id","effective_from");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "practitioner_shares" AS PERMISSIVE FOR ALL TO "app_user" USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid) WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);