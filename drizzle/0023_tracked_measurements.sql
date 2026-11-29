CREATE TABLE "tracked_measurements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"key" text NOT NULL,
	"value" double precision NOT NULL,
	"unit" text NOT NULL,
	"measured_on" date NOT NULL,
	"source_entry_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tracked_measurements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tracked_measurements" ADD CONSTRAINT "tracked_measurements_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_measurements" ADD CONSTRAINT "tracked_measurements_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_measurements" ADD CONSTRAINT "tracked_measurements_source_entry_id_form_entries_id_fk" FOREIGN KEY ("source_entry_id") REFERENCES "public"."form_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tracked_measurements_idx" ON "tracked_measurements" USING btree ("clinic_id","patient_id","key","measured_on");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "tracked_measurements" AS PERMISSIVE FOR ALL TO "app_user" USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid) WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);--> statement-breakpoint
-- Medical records are never hard-deleted from the app, and a reading is never edited (a correction is a new reading).
REVOKE DELETE, UPDATE ON "tracked_measurements" FROM app_user;
