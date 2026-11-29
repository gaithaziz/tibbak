-- A practitioner can't have two active appointments at the same time (plain Postgres: btree_gist is a standard contrib extension).
-- Cancelled and no-show appointments free the slot.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_overlap"
  EXCLUDE USING gist ("practitioner_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&)
  WHERE ("status" NOT IN ('cancelled', 'no_show') AND "deleted_at" IS NULL);--> statement-breakpoint
-- Appointments are medical records: soft-delete only.
REVOKE DELETE ON "appointments" FROM app_user;
